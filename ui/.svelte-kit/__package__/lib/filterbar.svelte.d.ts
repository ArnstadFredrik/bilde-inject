type $$ComponentProps = {
    minRating?: number;
    flagModus?: 'alle' | 'flagget' | 'uflagget';
    visAvviste?: boolean;
    /** Bare RAW-bilder — standard på. */
    kunRaw?: boolean;
};
declare const Filterbar: import("svelte").Component<$$ComponentProps, {}, "minRating" | "flagModus" | "visAvviste" | "kunRaw">;
type Filterbar = ReturnType<typeof Filterbar>;
export default Filterbar;
