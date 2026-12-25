import { ToolContext, PluginArtifact } from '../types/plugins.js';
import { v4 as uuidv4 } from 'uuid';
import { GoogleGenAI } from '@google/genai';

export class MiMoAdapter {
  private genAI: GoogleGenAI | null = null;

  constructor() {
    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey) {
      this.genAI = new GoogleGenAI({ apiKey });
    }
  }

  async generateText(prompt: string, context?: ToolContext): Promise<string> {
    const startTime = Date.now();
    if (this.genAI) {
      try {
        const response = await this.genAI.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: prompt
        });
        if (response.text) {
          return response.text;
        }
      } catch (err: any) {
        console.warn('[MiMoAdapter] Gemini text generation failed, falling back:', err.message);
      }
    }

    console.log(`[MiMoAdapter] Using fallback text generation for prompt: ${prompt}`);
    return `Synthesized response for: ${prompt} (${Date.now() - startTime}ms)`;
  }

  async generateImage(prompt: string): Promise<PluginArtifact> {
    const startTime = Date.now();
    console.log(`[MiMoAdapter] Generating image for prompt: ${prompt}`);

    if (this.genAI) {
      try {
        const response = await this.genAI.models.generateImages({
          model: 'imagen-3.0-generate-002',
          prompt,
          config: {
            numberOfImages: 1,
            outputMimeType: 'image/jpeg'
          }
        });

        const imageBytes = response.generatedImages?.[0]?.image?.imageBytes;
        if (imageBytes) {
          return {
            id: uuidv4(),
            type: "image",
            source: "mimo",
            data: `data:image/jpeg;base64,${imageBytes}`,
            metadata: {
              prompt,
              model: "imagen-3.0-generate-002",
              providerMode: "live",
              fallback: false,
              executionTimeMs: Date.now() - startTime
            },
            createdAt: Date.now()
          };
        }
      } catch (err: any) {
        console.warn('[MiMoAdapter] Imagen generation failed, using structured placeholder:', err.message);
      }
    }

    // Sanitize seed text for picsum fallback
    const sanitizedSeed = prompt.substring(0, 50).replace(/[^a-zA-Z0-9]/g, '_');
    return {
      id: uuidv4(),
      type: "image",
      source: "system",
      data: `https://picsum.photos/seed/${sanitizedSeed}/800/600`,
      metadata: {
        prompt,
        model: "placeholder-adapter",
        providerMode: "fallback",
        fallback: true,
        fallbackReason: this.genAI ? "Live image generation unavailable" : "GEMINI_API_KEY not configured",
        executionTimeMs: Date.now() - startTime
      },
      createdAt: Date.now()
    };
  }

  async analyzeImage(image: Buffer | string): Promise<any> {
    console.log(`[MiMoAdapter] Analyzing image`);
    if (this.genAI && Buffer.isBuffer(image)) {
      try {
        const response = await this.genAI.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { mimeType: 'image/jpeg', data: image.toString('base64') } },
                { text: 'Analyze this image and describe its key elements and symbols in JSON format.' }
              ]
            }
          ]
        });
        return { description: response.text || "Analyzed image", symbols: [] };
      } catch (err: any) {
        console.warn('[MiMoAdapter] Gemini image analysis fallback:', err.message);
      }
    }
    return { description: "An analyzed image", symbols: [] };
  }

  async generateVideo(prompt: string): Promise<PluginArtifact> {
    const startTime = Date.now();
    console.log(`[MiMoAdapter] Generating video for prompt: ${prompt}`);
    return {
      id: uuidv4(),
      type: "video",
      source: "system",
      data: "https://vjs.zencdn.net/v/oceans.mp4",
      metadata: {
        prompt,
        model: "preview-adapter",
        providerMode: "fallback",
        fallback: true,
        fallbackReason: "Live video generation backend is not configured",
        executionTimeMs: Date.now() - startTime
      },
      createdAt: Date.now()
    };
  }

  async transcribeAudio(audio: Buffer | string): Promise<string> {
    console.log(`[MiMoAdapter] Transcribing audio`);
    return "Transcribed audio stream";
  }

  async extractVideoInsights(video: Buffer | string): Promise<any> {
    console.log(`[MiMoAdapter] Extracting video insights`);
    return { scenes: [], objects: [] };
  }
}
