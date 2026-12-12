import { parseAnalyzeFoodResponse } from '../foodAnalysis';

const validObject = {
  observedFood: 'a yellow banana with brown spots',
  state: 'ripe',
  stateLabel: 'Ripe',
  confidencePercent: 70,
  visualCues: ['soft skin', 'brown speckles'],
  recommendation: 'Eat it today.',
};

describe('parseAnalyzeFoodResponse output validation', () => {
  it('passes a well-formed object through unchanged', () => {
    const result = parseAnalyzeFoodResponse(validObject, 200_000, 'banana');
    expect(result.state).toBe('ripe');
    expect(result.stateLabel).toBe('Ripe');
    expect(result.visualCues).toEqual(['soft skin', 'brown speckles']);
    expect(result.recommendation).toBe('Eat it today.');
    expect(result.labelMatch).toBe(true);
  });

  it('replaces an off-list state with unknown and labels it accordingly', () => {
    const result = parseAnalyzeFoodResponse({ ...validObject, state: 'definitely safe' }, 200_000, 'banana');
    expect(result.state).toBe('unknown');
    expect(result.stateLabel).toBe('Unknown');
  });

  it('drops non-string visual cues instead of passing them to rendering', () => {
    const result = parseAnalyzeFoodResponse(
      { ...validObject, visualCues: ['soft skin', { injected: true }, 42, null] },
      200_000,
      'banana',
    );
    expect(result.visualCues).toEqual(['soft skin']);
  });

  it('caps oversized free-text fields', () => {
    const long = 'x'.repeat(5000);
    const result = parseAnalyzeFoodResponse(
      { ...validObject, recommendation: long, stateLabel: long, visualCues: [long] },
      200_000,
      'banana',
    );
    expect(result.recommendation).toHaveLength(400);
    expect(result.stateLabel).toHaveLength(40);
    expect(result.visualCues[0]).toHaveLength(200);
  });

  it('applies the same validation on the markdown-fallback path', () => {
    const raw = '{"state":"not-a-state","visualCues":[{"a":1}],"recommendation":"Check it."}';
    const result = parseAnalyzeFoodResponse(raw, 200_000, 'banana');
    expect(result.state).toBe('unknown');
    expect(result.visualCues).toEqual([]);
  });
});
