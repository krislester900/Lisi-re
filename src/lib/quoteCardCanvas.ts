export type QuoteCardThemeId = 'paper' | 'sepia' | 'night';

export interface QuoteCardTheme {
  id: QuoteCardThemeId;
  label: string;
  background: string;
  cardFill: string;
  border: string;
  accent: string;
  quoteColor: string;
  metaColor: string;
  brandColor: string;
}

export const QUOTE_CARD_THEMES: Record<QuoteCardThemeId, QuoteCardTheme> = {
  paper: {
    id: 'paper',
    label: 'Papier',
    background: '#F7F4ED',
    cardFill: '#FFFDF8',
    border: '#D6D0C4',
    accent: '#9A3B29',
    quoteColor: '#1C1917',
    metaColor: '#57534E',
    brandColor: '#78716C',
  },
  sepia: {
    id: 'sepia',
    label: 'Sépia',
    background: '#EFE4D2',
    cardFill: '#F7EFE2',
    border: '#CBB89D',
    accent: '#7D3B23',
    quoteColor: '#2B1F16',
    metaColor: '#69533E',
    brandColor: '#7E654D',
  },
  night: {
    id: 'night',
    label: 'Nuit',
    background: '#0A0F1C',
    cardFill: '#111827',
    border: '#243044',
    accent: '#38BDF8',
    quoteColor: '#F1F5F9',
    metaColor: '#94A3B8',
    brandColor: '#64748B',
  },
};

export interface QuoteCardInput {
  quoteText: string;
  storyTitle: string;
  authorDisplayName: string;
  theme: QuoteCardThemeId;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        current = word;
      } else {
        lines.push(word);
        current = '';
      }
      if (lines.length >= maxLines) {
        break;
      }
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = `${last.replace(/[.,;:\s]+$/, '')}…`;
  }

  return lines;
}

export function renderQuoteCardDataUrl(input: QuoteCardInput): string {
  const palette = QUOTE_CARD_THEMES[input.theme] ?? QUOTE_CARD_THEMES.paper;
  const width = 1080;
  const height = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Impossible d’initialiser le rendu graphique de la carte.');
  }

  // Outer editorial frame
  ctx.fillStyle = palette.background;
  ctx.fillRect(0, 0, width, height);

  // Subtle paper frame inset
  const pad = 68;
  ctx.fillStyle = palette.cardFill;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(pad, pad, width - pad * 2, height - pad * 2, 24);
  ctx.fill();
  ctx.stroke();

  // Inner thin hairline rule
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(pad + 18, pad + 18, width - (pad + 18) * 2, height - (pad + 18) * 2, 16);
  ctx.stroke();

  // Opening quotation ornament
  ctx.fillStyle = palette.accent;
  ctx.font = 'italic 600 108px Georgia, "Times New Roman", serif';
  ctx.textBaseline = 'top';
  ctx.fillText('«', pad + 64, pad + 56);

  // Quote body sizing adaptive to text length
  const trimmedQuote = input.quoteText.trim();
  let fontSize = 44;
  let lineHeight = 66;
  let maxLines = 9;
  if (trimmedQuote.length > 260) {
    fontSize = 36;
    lineHeight = 54;
    maxLines = 11;
  }
  if (trimmedQuote.length > 420) {
    fontSize = 31;
    lineHeight = 46;
    maxLines = 13;
  }

  ctx.fillStyle = palette.quoteColor;
  ctx.font = `400 ${fontSize}px Georgia, "Times New Roman", serif`;
  const textMaxWidth = width - (pad + 76) * 2;
  const lines = wrapTextLines(ctx, `${trimmedQuote} »`, textMaxWidth, maxLines);

  const totalTextHeight = lines.length * lineHeight;
  const textStartY = Math.max(pad + 190, Math.round((height - totalTextHeight) / 2) - 24);

  lines.forEach((line, idx) => {
    ctx.fillText(line, pad + 76, textStartY + idx * lineHeight);
  });

  // Divider accent bar
  const footerTop = height - pad - 148;
  ctx.fillStyle = palette.accent;
  ctx.fillRect(pad + 76, footerTop, 68, 3);

  // Story title & strictly respected author name (preserving anonymity)
  const safeAuthor = input.authorDisplayName.trim() || 'Auteur anonyme';
  ctx.fillStyle = palette.quoteColor;
  ctx.font = '600 28px Georgia, "Times New Roman", serif';
  const titleLines = wrapTextLines(ctx, input.storyTitle.trim() || 'Extrait littéraire', textMaxWidth, 1);
  if (titleLines[0]) {
    ctx.fillText(titleLines[0], pad + 76, footerTop + 24);
  }

  ctx.fillStyle = palette.metaColor;
  ctx.font = '400 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Par ${safeAuthor}`, pad + 76, footerTop + 66);

  // Brand footer mark
  ctx.fillStyle = palette.brandColor;
  ctx.font = '600 18px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('LISIÈRE · CARNET DE CITATIONS', width - pad - 76, footerTop + 70);
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}

export function downloadQuoteCardPng(input: QuoteCardInput): void {
  const dataUrl = renderQuoteCardDataUrl(input);
  const link = document.createElement('a');
  const slug = input.storyTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  link.href = dataUrl;
  link.download = `lisiere-citation-${slug || 'extrait'}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
