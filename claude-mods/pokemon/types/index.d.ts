/** null: there is no herdr-app with the critter mod here, so no button. */
export type Switch = 'on' | 'off' | null

declare module 'claude-code' {
  interface PluginState {
    pokemon: { state: Switch }
  }
}
