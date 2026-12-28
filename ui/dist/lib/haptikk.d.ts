/**
 * Haptisk respons for touch-enheter. På enheter uten vibrasjons-API
 * (desktop) er dette en stille no-op. Forenklet, avhengighetsfri
 * fellesversjon — bilde-inject har en rikere web-haptics-variant
 * lokalt for storvisningen.
 */
export declare function haptikk(type?: 'selection' | 'soft'): void;
