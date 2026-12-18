// The "pokemon" button above the prompt: turns the herdr-app's critter mod on and off.
// The truth is herdr-app's shared value "critter.off", kept in shared.json, so every session,
// and the app's own command, shows the same.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Switch } from '../types'

const SYNC_MS = 5000 // how late another session's press shows here

const stateAtom = atom({ plugin: 'pokemon', key: 'state' } as const, null)

// $.fs.read doesn't expand `~`.
let file = ''
async function sharedFile($: EngineInterface): Promise<string> {
  if (file === '') file = `${(await $.process.run(['printenv', 'HOME'])).stdout.trim()}/.config/herdr-app/shared.json`
  return file
}

async function current($: EngineInterface): Promise<Switch> {
  try {
    const shared = JSON.parse(await $.fs.read(await sharedFile($))) as Record<string, unknown>
    return 'critter.ball' in shared ? (shared['critter.off'] === true ? 'off' : 'on') : null
  } catch {
    return null
  }
}

async function sync($: EngineInterface): Promise<void> {
  const now = await current($)
  if (now !== (await read($, stateAtom))) await update($, stateAtom, () => now)
}

async function press($: EngineInterface): Promise<void> {
  const to = (await current($)) === 'off' ? 'on' : 'off'
  try {
    const { exitCode } = await $.process.run(['herdr-app', 'do', `critter.${to}`])
    if (exitCode !== 0) throw new Error()
    await update($, stateAtom, () => to)
  } catch {
    $.ui.toast('pokemon: no answer from herdr-app')
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await sync($)
    $.clock.every(SYNC_MS, () => void sync($))
    return result
  })

  // At the end of context-gauge's row. The engine asks each plugin for a row of its own,
  // so there is one here too, for when context-gauge isn't drawing; the list drops the spare.
  on('ui.render', { component: 'AbovePrompt', plugin: ['context-gauge', 'pokemon'] }, async ($, e, next) => {
    const state = await read($, stateAtom)
    const theirs = await next(e)
    if (e.props.hasSurvey || state === null) return theirs
    const { Box, Button, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="row" columnGap={2}>
        {theirs}
        <Button key="pokemon" plain onPress={() => press($)}>
          <Text color={state === 'on' ? 'success' : 'inactive'}>{state === 'on' ? '●' : '○'}</Text>
          <Text dimColor={state === 'off'}> pokemon</Text>
        </Button>
      </Box>
    )
  })

  on('ui.render', { component: 'AbovePromptList' }, ($, e, next) => {
    const { rows } = e.props
    if (!rows.some(row => row.plugin === 'context-gauge')) return next(e)
    return next({ ...e, props: { ...e.props, rows: rows.filter(row => row.plugin !== 'pokemon') } })
  })
}
