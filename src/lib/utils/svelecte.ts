// Svelecte 过滤后不会重置下拉列表的 scrollTop，旧滚动位置会让结果看起来停留在列表底部
export function resetSvelecteScrollOnInput(node: HTMLElement) {
    const handleInput = (event: Event) => {
        const target = event.target;
        if (!(target instanceof HTMLInputElement)) return;
        // 等 Svelecte 完成本轮过滤渲染后再重置滚动位置
        setTimeout(() => {
            const scrollEl = node.querySelector<HTMLElement>('.sv_dropdown.is-open .sv-dropdown-scroll');
            if (scrollEl) scrollEl.scrollTop = 0;
        }, 0);
    };

    node.addEventListener('input', handleInput, true);

    return {
        destroy() {
            node.removeEventListener('input', handleInput, true);
        }
    };
}
