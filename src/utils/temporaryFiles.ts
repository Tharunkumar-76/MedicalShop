import {FileSystem} from 'react-native-file-access';

export async function discardTemporaryImage(imageUri: string): Promise<void> {
  const path = imageUri.replace(/^file:\/\//, '');

  if (!path) {
    return;
  }

  try {
    if (await FileSystem.exists(path)) {
      await FileSystem.unlink(path);
    }
  } catch {
    // Cleanup is best-effort; the camera file is in the OS temporary directory.
  }
}
