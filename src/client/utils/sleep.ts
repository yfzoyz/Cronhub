/** 等待指定毫秒（轮询循环用；BackupDialog / UpgradeDialog / Setup 原先各写一份）。 */
export const sleep = (ms: number): Promise<void> => new Promise<void>((r) => setTimeout(r, ms));
