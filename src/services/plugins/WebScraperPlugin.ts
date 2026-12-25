import { Plugin, PluginArtifact, ToolContext } from '../../types/plugins.js';
import { v4 as uuidv4 } from 'uuid';
import { validateExternalUrl } from '../../server/security.js';

export class WebScraperPlugin implements Plugin {
  id = 'tool.webscraper';
  name = 'Web Content Scraper';
  type = 'analysis' as const;
  capabilities = ['scrape.url', 'extract.text', 'extract.metadata'];

  async execute(input: any, context: ToolContext): Promise<PluginArtifact> {
    const { action, url } = input;
    const startTime = Date.now();

    const parsedUrl = validateExternalUrl(url);

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);

      let currentUrl = parsedUrl.toString();
      let res: Response | null = null;
      for (let hops = 0; hops < 4; hops++) {
        res = await fetch(currentUrl, {
          signal: controller.signal,
          redirect: 'manual',
          headers: {
            'User-Agent': 'bldr-scraper-runtime/1.0',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
          }
        });
        if (res.status >= 300 && res.status < 400) {
          const location = res.headers.get('location');
          if (!location) break;
          const nextUrl = new URL(location, currentUrl).toString();
          currentUrl = validateExternalUrl(nextUrl).toString();
          continue;
        }
        break;
      }
      clearTimeout(timeoutId);

      if (!res || !res.ok) {
        throw new Error(`HTTP fetch failed with status ${res?.status ?? 'unknown'}: ${res?.statusText ?? 'no response'}`);
      }

      const html = await res.text();

      // Extract title
      const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
      const title = titleMatch ? titleMatch[1].trim() : '';

      // Extract description
      const descMatch = html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i);
      const description = descMatch ? descMatch[1].trim() : '';

      // Clean HTML to extract text content
      const cleanedText = html
        .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
        .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      // Extract links
      const linkRegex = /<a\s+(?:[^>]*?\s+)?href=(["'])(.*?)\1/gi;
      const links: string[] = [];
      let match;
      while ((match = linkRegex.exec(html)) !== null && links.length < 30) {
        if (match[2] && !match[2].startsWith('#') && !match[2].startsWith('javascript:')) {
          links.push(match[2]);
        }
      }

      if (action === 'extract.metadata') {
        return {
          id: uuidv4(),
          type: 'json',
          source: 'system',
          data: {
            url,
            title,
            description,
            linksCount: links.length,
            contentLength: cleanedText.length
          },
          metadata: {
            executionTimeMs: Date.now() - startTime
          },
          createdAt: Date.now()
        };
      }

      // Default: scrape.url / extract.text
      return {
        id: uuidv4(),
        type: 'text',
        source: 'system',
        data: cleanedText.substring(0, 10000), // Cap payload length
        metadata: {
          prompt: url,
          path: title,
          executionTimeMs: Date.now() - startTime
        },
        createdAt: Date.now()
      };
    } catch (err: any) {
      return {
        id: uuidv4(),
        type: 'json',
        source: 'system',
        data: {
          error: err.message,
          url
        },
        metadata: {
          executionTimeMs: Date.now() - startTime
        },
        createdAt: Date.now()
      };
    }
  }

  validate(input: any): boolean {
    return !!(input && input.url && typeof input.url === 'string');
  }
}
