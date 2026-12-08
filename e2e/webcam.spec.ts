import { expect } from '@playwright/test';
import { test } from './support/fixtures';

test.use({
    permissions: ['camera'],
    launchOptions: { args: ['--use-fake-device-for-media-stream'] },
});

test('网页摄像头可拍照、重拍并进入裁剪', async ({ page, scenario }) => {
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
