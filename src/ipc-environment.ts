export const ipcKeys = ['NODE_CHANNEL_FD', 'NODE_CHANNEL_SERIALIZATION_MODE'] as const;
export const isIpcKey = (name: string) => ipcKeys.some(key => key === (process.platform === 'win32' ? name.toUpperCase() : name));
export const childEnvironment = () => Object.fromEntries(Object.entries(process.env).filter(([key]) => !isIpcKey(key)));

// The runtime must already have attached the channel. Deleting process.env alone
// under Bun does not change the environment seen by native subprocess launchers.
export async function scrubAttachedIpc(): Promise<void> {
  const { unsetEnv } = await import('@oh-my-pi/pi-utils/unset-env');
  unsetEnv(ipcKeys);
}
