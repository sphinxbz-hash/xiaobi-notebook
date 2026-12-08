import { expect } from '@playwright/test';
import { test } from './support/fixtures';

test('网页摄像头可拍照、重拍并进入裁剪', async ({ page, scenario }) => {
    // 托管运行器没有摄像头。用固定题图产生真实的视频轨道，让像素和生命周期都可断言。
    await page.addInitScript(() => {
        Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
            value: async (options: MediaStreamConstraints) => {
                if (options.audio !== false || !options.video) throw new Error('仅允许请求视频');
                const sheet = document.createElement('canvas');
                sheet.width = 640;
                sheet.height = 480;
                const ctx = sheet.getContext('2d')!;
                function draw() {
                    ctx.fillStyle = 'white';
                    ctx.fillRect(0, 0, 640, 480);
                    ctx.fillStyle = '#1843bc';
                    ctx.fillRect(15, 15, 60, 60);
                    ctx.fillStyle = 'black';
                    ctx.font = '32px sans-serif';
                    ctx.fillText('2x + 5 = 13', 80, 150);
                }
                draw();
                const stream = sheet.captureStream(10);
                const timer = window.setInterval(() => {
                    if (stream.active) draw();
                    else window.clearInterval(timer);
                }, 100);
                return stream;
            },
        });
    });
    await scenario.login(page);
    await page.goto('/');
    const open = page.getByRole('button', { name: '打开电脑摄像头' });
    await open.click();
    const player = page.getByRole('dialog').locator('video');
    const snap = page.getByRole('button', { name: '拍下题目' });
    await expect(snap).toBeEnabled();
    const stream = await player.evaluateHandle(video => (video as HTMLVideoElement).srcObject as MediaStream);
    expect(await stream.evaluate(s => s.getAudioTracks().length)).toBe(0);
    await snap.click();
    await expect(page.getByRole('img', { name: '拍下的题目照片' })).toBeVisible();
    await expect.poll(() => stream.evaluate(s => s.getVideoTracks()[0].readyState)).toBe('ended');
    await page.getByRole('button', { name: '重拍' }).click();
    await expect(snap).toBeEnabled();
    const second = await player.evaluateHandle(video => (video as HTMLVideoElement).srcObject as MediaStream);
    await page.keyboard.press('Escape');
    await expect.poll(() => second.evaluate(s => s.getVideoTracks()[0].readyState)).toBe('ended');
    await open.click();
    await snap.click();
    await page.getByRole('button', { name: '使用照片' }).click();
    await expect(page.getByRole('heading', { name: /裁剪|Crop/ })).toBeVisible();
    const image = page.locator('.ReactCrop img').first();
    await expect.poll(() => image.evaluate(el => {
        const img = el as HTMLImageElement;
        if (!img.complete || !img.naturalWidth) return false;
        const frame = document.createElement('canvas').getContext('2d')!;
        frame.drawImage(img, 0, 0, 640, 480);
        const [r, g, b] = frame.getImageData(42, 42, 1, 1).data;
        return b > 145 && r < 80 && g < 120;
    })).toBe(true);
});

test('拒绝摄像头权限后仍可返回上传页', async ({ page, scenario }) => {
    await page.addInitScript(() => {
        Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
            value: async () => { throw new DOMException('Denied', 'NotAllowedError'); },
        });
    });
    await scenario.login(page);
    await page.goto('/');
    const open = page.getByRole('button', { name: '打开电脑摄像头' });
    await open.click();
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('摄像头权限');
    await page.keyboard.press('Escape');
    await expect(open).toBeFocused();
});
