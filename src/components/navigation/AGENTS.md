# Navigation map
- Keep navigation source and casing/line layer identities stable, restoring each independently on style.load and fitting new routes after style readiness; this prevents missing or duplicate road geometry.
- Convert semantic CSS colors to browser-resolved sRGB before passing them to Mapbox paint properties, and restore missing layers at idle when style.load precedes readiness; Mapbox does not parse OKLCH tokens.
