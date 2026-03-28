declare module "next-pwa" {
    // Type shim: `next-pwa` ships without bundled TS types in this setup.
    // We only need to satisfy `next.config.ts` import typing.
    const nextPwa: (options: Record<string, unknown>) => (config: unknown) => unknown;
    export default nextPwa;
}

