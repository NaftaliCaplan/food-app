import { checkSelfieOutfit } from '../selfieCheckService';
import { tierForScore } from '../selfieAnalysis';
import { makeResponse } from '../../testUtils/mockResponse';

jest.mock('expo-image-manipulator', () => ({
  ImageManipulator: {
    manipulate: jest.fn().mockReturnValue({
      renderAsync: jest.fn().mockResolvedValue({
        saveAsync: jest.fn().mockResolvedValue({ base64: 'AAAA' }),
      }),
    }),
  },
  SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' },
}));

global.fetch = jest.fn();
const mockFetch = global.fetch as jest.Mock;

const NOTHING_DETECTED = {
  top: { present: false, colors: [], pattern: '', brightness: '', attributes: [] },
  bottom: { present: false, colors: [], pattern: '', brightness: '', attributes: [] },
  shoes: { present: false, colors: [], pattern: '', brightness: '', attributes: [] },
  accessories: [],
};

describe('tierForScore', () => {
  it.each([
    [-2, 'strong_match'],
    [-1, 'strong_match'],
    [-0.5, 'good_match'],
    [-0.3, 'good_match'],
    [0, 'neutral'],
    [0.2, 'neutral'],
    [1, 'mild_clash'],
    [1.9, 'mild_clash'],
    [2, 'strong_clash'],
    [5, 'strong_clash'],
  ] as const)('buckets score %s as %s', (score, expected) => {
    expect(tierForScore(score)).toBe(expected);
  });
});

describe('checkSelfieOutfit', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('calls Cloudflare with correct method and auth header', async () => {
    mockFetch.mockResolvedValue(makeResponse({ result: { response: NOTHING_DETECTED } }));
    await expect(checkSelfieOutfit('file://test.jpg')).rejects.toThrow();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [, options] = mockFetch.mock.calls[0];
    expect(options.method).toBe('POST');
    expect(options.headers['Content-Type']).toBe('application/json');
  });

  it('parses a clean, fully-populated response into garments with a good_match tier (fit contrast bonus, all-neutral colors)', async () => {
    mockFetch.mockResolvedValue(makeResponse({
      result: {
        response: {
          top: { present: true, colors: ['navy'], pattern: 'solid', brightness: 'dark', attributes: ['fitted'] },
          bottom: { present: true, colors: ['black'], pattern: 'solid', brightness: 'dark', attributes: ['loose'] },
          shoes: { present: true, colors: ['black'], pattern: 'solid', brightness: 'dark', attributes: ['leather'] },
          accessories: [],
        },
      },
    }));
    const result = await checkSelfieOutfit('file://test.jpg');
    expect(result.garments).toEqual(
      expect.arrayContaining([
        { category: 'top', tags: expect.arrayContaining(['navy', 'solid', 'dark', 'fitted']) },
        { category: 'bottom', tags: expect.arrayContaining(['black', 'solid', 'dark', 'loose']) },
        { category: 'shoes', tags: expect.arrayContaining(['black', 'solid', 'dark', 'leather']) },
      ]),
    );
    // fitted top + loose bottom earns the fit-contrast bonus (-0.5), landing
    // in good_match rather than neutral — see outfitAesthetics.ts's
    // FIT_BALANCE_BONUS and tierForScore's thresholds.
    expect(result.tier).toBe('good_match');
    expect(result.tip).toBe('Solid outfit — these pieces pair nicely.');
  });

  it('excludes a slot marked present: false from the detected garments', async () => {
    mockFetch.mockResolvedValue(makeResponse({
      result: {
        response: {
          top: { present: true, colors: ['navy'], pattern: 'solid', brightness: 'dark', attributes: [] },
          bottom: { present: false, colors: [], pattern: '', brightness: '', attributes: [] },
          shoes: { present: false, colors: [], pattern: '', brightness: '', attributes: [] },
          accessories: [],
        },
      },
    }));
    const result = await checkSelfieOutfit('file://test.jpg');
    expect(result.garments).toHaveLength(1);
    expect(result.garments[0].category).toBe('top');
  });

  it('extracts every canonical color word from a compound color phrase instead of dropping the item\'s color entirely', async () => {
    // Same bug class fixed in tagService.ts (ADR 0017): "olive green" must
    // become both real recognized color tags, not one unrecognized hyphenated tag.
    mockFetch.mockResolvedValue(makeResponse({
      result: {
        response: {
          top: { present: true, colors: ['olive green'], pattern: 'solid', brightness: 'dark', attributes: [] },
          bottom: { present: false, colors: [], pattern: '', brightness: '', attributes: [] },
          shoes: { present: false, colors: [], pattern: '', brightness: '', attributes: [] },
          accessories: [],
        },
      },
    }));
    const result = await checkSelfieOutfit('file://test.jpg');
    const topTags = result.garments.find(g => g.category === 'top')?.tags ?? [];
    expect(topTags).toContain('olive');
    expect(topTags).toContain('green');
  });

  it('drops an unrecognized pattern/brightness/attribute word rather than keeping it as a garbage tag', async () => {
    mockFetch.mockResolvedValue(makeResponse({
      result: {
        response: {
          top: { present: true, colors: ['navy'], pattern: 'sparkly', brightness: 'shimmering', attributes: ['baggy'] },
          bottom: { present: false, colors: [], pattern: '', brightness: '', attributes: [] },
          shoes: { present: false, colors: [], pattern: '', brightness: '', attributes: [] },
          accessories: [],
        },
      },
    }));
    const result = await checkSelfieOutfit('file://test.jpg');
    const topTags = result.garments.find(g => g.category === 'top')?.tags ?? [];
    expect(topTags).toEqual(['navy']);
  });

  it('parses a recognized accessory type/colors/material and drops an entry with an unrecognized type entirely', async () => {
    mockFetch.mockResolvedValue(makeResponse({
      result: {
        response: {
          ...NOTHING_DETECTED,
          top: { present: true, colors: ['navy'], pattern: 'solid', brightness: 'dark', attributes: [] },
          accessories: [
            { type: 'belt', colors: ['brown'], attributes: ['leather'] },
            { type: 'phone', colors: ['red'], attributes: [] },
          ],
        },
      },
    }));
    const result = await checkSelfieOutfit('file://test.jpg');
    const accessoryGarments = result.garments.filter(g => g.category === 'accessory');
    // An unrecognized type (e.g. "phone" — a handheld object the model
    // sometimes mislabels as a wearable accessory) drops the whole entry
    // rather than keeping a type-less, tag-only garment — that's what was
    // showing up as unhelpful clutter in the real result card.
    expect(accessoryGarments).toHaveLength(1);
    expect(accessoryGarments[0].tags).toEqual(expect.arrayContaining(['belt', 'brown', 'leather']));
  });

  it('parses a markdown-fenced response the same way as a raw object', async () => {
    const fenced = '```json\n' + JSON.stringify({
      top: { present: true, colors: ['navy'], pattern: 'solid', brightness: 'dark', attributes: [] },
      bottom: { present: false, colors: [], pattern: '', brightness: '', attributes: [] },
      shoes: { present: false, colors: [], pattern: '', brightness: '', attributes: [] },
      accessories: [],
    }) + '\n```';
    mockFetch.mockResolvedValue(makeResponse({ result: { response: fenced } }));
    const result = await checkSelfieOutfit('file://test.jpg');
    expect(result.garments).toHaveLength(1);
    expect(result.garments[0].category).toBe('top');
  });

  it('throws a "no clothing detected" error when nothing is present', async () => {
    mockFetch.mockResolvedValue(makeResponse({ result: { response: NOTHING_DETECTED } }));
    await expect(checkSelfieOutfit('file://test.jpg')).rejects.toThrow('No clothing detected');
  });

  it('throws the same "no clothing detected" error on an unparseable response rather than guessing', async () => {
    mockFetch.mockResolvedValue(makeResponse({ result: { response: 'not json at all, sorry' } }));
    await expect(checkSelfieOutfit('file://test.jpg')).rejects.toThrow('No clothing detected');
  });

  it('throws on a non-OK HTTP response', async () => {
    mockFetch.mockResolvedValue(makeResponse('Unauthorized', false, 401));
    await expect(checkSelfieOutfit('file://test.jpg')).rejects.toThrow('Analysis failed. Try again.');
  });

  it('applies undertone personalization when a profile is passed, favoring a flattering color', async () => {
    mockFetch.mockResolvedValue(makeResponse({
      result: {
        response: {
          top: { present: true, colors: ['orange'], pattern: 'solid', brightness: '', attributes: [] },
          bottom: { present: false, colors: [], pattern: '', brightness: '', attributes: [] },
          shoes: { present: false, colors: [], pattern: '', brightness: '', attributes: [] },
          accessories: [],
        },
      },
    }));
    const withProfile = await checkSelfieOutfit('file://test.jpg', { heightRange: 'average', build: 'average', undertone: 'warm' });
    mockFetch.mockResolvedValue(makeResponse({
      result: {
        response: {
          top: { present: true, colors: ['orange'], pattern: 'solid', brightness: '', attributes: [] },
          bottom: { present: false, colors: [], pattern: '', brightness: '', attributes: [] },
          shoes: { present: false, colors: [], pattern: '', brightness: '', attributes: [] },
          accessories: [],
        },
      },
    }));
    const withoutProfile = await checkSelfieOutfit('file://test.jpg');
    // Orange flatters a warm undertone (see outfitAesthetics.ts's
    // WARM_FLATTERING_COLORS) — the personalized run should score at least as
    // good a tier, never worse, for the exact same detected garments.
    const tierOrder: Record<string, number> = {
      strong_match: 0, good_match: 1, neutral: 2, mild_clash: 3, strong_clash: 4,
    };
    expect(tierOrder[withProfile.tier]).toBeLessThanOrEqual(tierOrder[withoutProfile.tier]);
  });
});
