/**
 * Haptisk respons for touch-enheter. På enheter uten vibrasjons-API
 * (desktop) er dette en stille no-op. Forenklet, avhengighetsfri
 * fellesversjon — bilde-inject har en rikere web-haptics-variant
 * lokalt for storvisningen.
 */
export function haptikk(type = 'selection') {
    if (typeof navigator === 'undefined' || !('vibrate' in navigator))
        return;
    try {
        navigator.vibrate(type === 'selection' ? 10 : 5);
    }
    catch {
        // enheten vibrerer ikke — helt ok
    }
}
