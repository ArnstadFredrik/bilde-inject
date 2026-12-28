import type { Snippet } from 'svelte';
type $$ComponentProps = {
    aar: number;
    antall: number;
    /** Søk aktivt: folden tvinges åpen slik treffene er synlige. */
    tvungenApen?: boolean;
    /** Nyeste år åpnes som standard. */
    defaultApen?: boolean;
    children: Snippet;
};
declare const ArsGruppe: import("svelte").Component<$$ComponentProps, {}, "">;
type ArsGruppe = ReturnType<typeof ArsGruppe>;
export default ArsGruppe;
