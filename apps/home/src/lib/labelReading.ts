/**
 * Whether the app reads a photographed label, and looks the model up.
 *
 * **On, by the owner's decision (December 2026).** `netlify.toml` sets it for
 * the web build. It is still a switch because both calls spend prepaid credit on
 * the operator's Gemini key: that ran out the day before launch, every read came
 * back `402`, and the walkthrough had to go back to asking by hand.
 *
 * Off, nothing calls `read-label` or `lookup-product`: the walkthrough takes
 * the photo and asks for the make and model; the thing's page shows neither the
 * *Read from the label* card nor *What the maker says*; and the House tab counts
 * no labels to check.
 *
 * It is `EXPO_PUBLIC_LABEL_READING`, on only when it is exactly `on`, so a local
 * or native build without it is off. If the key runs out again, take it out of
 * `netlify.toml` and redeploy. Read on each call rather than once, so a test can
 * turn it on and off; Expo inlines the value at build time either way.
 */
export function labelReadingEnabled(): boolean {
  return process.env.EXPO_PUBLIC_LABEL_READING === 'on';
}
