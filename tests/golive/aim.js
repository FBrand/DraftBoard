/**
 * Drag as somebody watching the highlight would: to the middle of the target, and if another spot
 * lights up, on along the row until the meant one does. That the middle is not enough is a fault of
 * its own, tested by name in shared/chartdrag.spec.js; this keeps it from hiding every other one.
 */
export async function aimTo(page, source, target) {
    const box = l => l.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    const from = await box(source);
    const to = await box(target);
    const x = to.x + to.width / 2, y = to.y + to.height / 2;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(60);
    await page.mouse.move(x, y, { steps: 16 });
    const lit = () => target.evaluate(el => el.classList.contains('drag-over') || !!el.querySelector('.drag-over'));
    for (const dx of [0, 15, 30, 45, 60, 75, 90, 105, -15, -30, -45, -60, -75, -90]) {
        await page.mouse.move(x + dx, y);
        await page.waitForTimeout(60);
        if (await lit()) break;
    }
    const found = await lit();
    await page.mouse.up();
    await page.waitForTimeout(300);
    return found;
}
