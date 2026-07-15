import TextRecognition from '@react-native-ml-kit/text-recognition';

export async function runOCR(imageUri: string): Promise<string> {
  try {
    if (!imageUri.trim()) {
      throw new Error('The captured image URI is empty.');
    }

    const result = await TextRecognition.recognize(imageUri);
    const text = result.text.trim();

    if (!text) {
      throw new Error('No readable text was found in the captured image.');
    }

    return text;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Text recognition failed: ${message}`);
  }
}

export const ocrService = {runOCR};
