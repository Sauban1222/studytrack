import { GoogleGenAI, Type, type Schema } from '@google/genai';

const MODEL_NAME = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function generateStructuredJSON<T>(params: {
  systemInstruction: string;
  prompt: string;
  schema: Schema;
}): Promise<T> {
  const ai = getGeminiClient();
  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: params.prompt,
    config: {
      systemInstruction: params.systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: params.schema,
    },
  });

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }
  return JSON.parse(rawText) as T;
}

export async function generateOcrFromImage(params: {
  base64Image: string;
  mimeType: string;
  pageNumber: number;
}): Promise<string> {
  const ai = getGeminiClient();
  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: params.mimeType,
            data: params.base64Image,
          },
        },
        {
          text: `Transcribe all readable text, headings, definitions, and formulas from page ${params.pageNumber} of this textbook accurately. Do not invent missing words. Preserve heading hierarchy with plain text.`,
        },
      ],
    },
  });
  return (response.text ?? '').trim();
}

export { Type };
