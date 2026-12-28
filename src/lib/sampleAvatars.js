/* The ready-made profile icons. To add or remove one, change the SVG files in src/assets/avatars.
   The number in a file name sets its place; the rest is the name that screen readers say. */
const files = import.meta.glob('../assets/avatars/*.svg', { query: '?raw', import: 'default', eager: true });

export const SAMPLE_AVATARS = Object.entries(files)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([path, svg]) => ({
    name: path
      .replace(/^.*\/\d+-/, '')
      .replace('.svg', '')
      .replaceAll('-', ' '),
    src: 'data:image/svg+xml,' + encodeURIComponent(svg.trim()),
  }));
