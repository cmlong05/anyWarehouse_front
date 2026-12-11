/**
 * HTTP 客户端
 * 
 * 提供基础的 HTTP 请求功能
 */
import { config } from '$lib/config';

export class ApiError extends Error {
    status: number;
    code?: string;

    constructor(message: string, status: number, code?: string) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
        this.code = code;
    }
}

/**
 * 解析 DRF 错误响应为人类可读字符串
 * 支持格式：
 *   { detail: "msg" }
 *   { field: ["msg1", "msg2"] }
 *   { non_field_errors: ["msg"] }
 *   { message: "msg" }
 */
function parseDrfError(data: unknown): string {
    if (!data || typeof data !== 'object') return '';

    const obj = data as Record<string, unknown>;

    // DRF 通用错误 / 自定义 exception_handler
    if (typeof obj.detail === 'string') return obj.detail;

    // 自定义 error / message 字段
    if (typeof obj.error === 'string') return obj.error;
    if (typeof obj.message === 'string') return obj.message;

    // 字段级别错误：拼接所有字段的错误信息
    const messages: string[] = [];
    for (const [key, value] of Object.entries(obj)) {
        if (Array.isArray(value)) {
            const fieldMsgs = value
                .map((v: unknown) => {
                    const s = typeof v === 'string' ? v : JSON.stringify(v);
                    // 将 DRF UniqueTogetherValidator 英文报错翻译为友好中文
                    if (s.includes('must make a unique set')) {
                        return '该记录已存在，请勿重复提交';
                    }
                    return s;
                })
                .join('；');
            if (key === 'non_field_errors') {
                messages.push(fieldMsgs);
            } else {
                messages.push(`${key}: ${fieldMsgs}`);
            }
        } else if (typeof value === 'string') {
            messages.push(`${key}: ${value}`);
        }
    }
    return messages.join('\n');
}

export class ApiClient {
    private baseURL: string;
    private timeout: number;

    constructor(baseURL: string = config.API_BASE_URL, timeout: number = 30000) {
        this.baseURL = baseURL;
        this.timeout = timeout;
    }

    private async request<T>(
        url: string,
        options: RequestInit = {},
        isFormData: boolean = false
    ): Promise<T> {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), this.timeout);

        try {
            const headers: Record<string, string> = {};
            if (!isFormData) {
                headers['Content-Type'] = 'application/json';
            }

            // Include CSRF token for mutating requests
            const method = (options.method || 'GET').toUpperCase();
            if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
                const csrfToken = this.getCsrfToken();
                if (csrfToken) {
                    headers['X-CSRFToken'] = csrfToken;
                }
            }

            const response = await fetch(`${this.baseURL}${url}`, {
                ...options,
                cache: 'no-store',
                credentials: 'include',
                signal: controller.signal,
                headers: {
                    ...headers,
                    ...options.headers,
                },
            });

            clearTimeout(timeoutId);

            if (response.status === 401 && typeof window !== 'undefined') {
                window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname)}`;
                throw new ApiError('未登录', 401);
            }

            if (!response.ok) {
                let message = `HTTP ${response.status}: ${response.statusText}`;
                let code: string | undefined;

                try {
                    const errorData = await response.json();
                    message = parseDrfError(errorData) || message;
                    code = errorData.code;
                } catch {
                    // 如果无法解析错误响应，使用默认错误信息
                }

                throw new ApiError(message, response.status, code);
            }

            // 处理空响应体（204 No Content 等）
            const text = await response.text();
            if (!text) return undefined as T;
            try {
                return JSON.parse(text) as T;
            } catch {
                throw new ApiError('无效的响应格式', response.status);
            }
        } catch (error) {
            clearTimeout(timeoutId);

            if (error instanceof Error && error.name === 'AbortError') {
                throw new ApiError('请求超时', 408, 'TIMEOUT');
            }

            throw error;
        }
    }

    async get<T>(url: string, params?: Record<string, string>): Promise<T> {
        const searchParams = params ? new URLSearchParams(params) : null;
        const fullUrl = searchParams ? `${url}?${searchParams}` : url;
        
        return this.request<T>(fullUrl, {
            method: 'GET',
        });
    }

    async post<T>(url: string, data?: unknown, isFormData: boolean = false): Promise<T> {
        return this.request<T>(url, {
            method: 'POST',
            body: data ? (isFormData ? data as FormData : JSON.stringify(data)) : undefined,
        }, isFormData);
    }

    async put<T>(url: string, data?: unknown, isFormData: boolean = false): Promise<T> {
        return this.request<T>(url, {
            method: 'PUT',
            body: data ? (isFormData ? data as FormData : JSON.stringify(data)) : undefined,
        }, isFormData);
    }

    async patch<T>(url: string, data?: unknown, isFormData: boolean = false, keepalive: boolean = false): Promise<T> {
        return this.request<T>(url, {
            method: 'PATCH',
            body: data ? (isFormData ? data as FormData : JSON.stringify(data)) : undefined,
            keepalive,
        }, isFormData);
    }

    async delete<T>(url: string): Promise<T> {
        return this.request<T>(url, {
            method: 'DELETE',
        });
    }

    /** 删除请求 - 不解析响应体（用于返回 204 No Content 的接口） */
    async deleteNoContent(url: string): Promise<void> {
        return this.request<void>(url, { method: 'DELETE' });
    }

    private getCsrfToken(): string {
        if (typeof document === 'undefined') return '';
        const match = document.cookie.match(/csrftoken=([^;]+)/);
        return match ? match[1] : '';
    }
}

// 默认 API 客户端实例
export const apiClient = new ApiClient();
