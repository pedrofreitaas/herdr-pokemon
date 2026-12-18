import { expect, test } from 'claude-code/testing'

const BAND = { plugin: 'pokemon', component: 'AbovePrompt', requestId: 'AbovePrompt', props: { hasSurvey: false }, surface: 'terminal' } as any

test('shows the state of shared.json and a press flips it', async ($, on) => {
  let off = false
  const ran: string[] = []
  on('fs.read', (_: any, e: any) => ({ value: e.path !== '/home/me/.config/herdr-app/shared.json' ? '' : JSON.stringify({ 'critter.ball': 'home', 'critter.off': off }) }) as any)
  on('process.run', (_: any, e: any) => {
    if (e.argv[0] === 'printenv') return { value: { exitCode: 0, stdout: '/home/me\n', stderr: '' } } as any
    ran.push(e.argv.join(' '))
    off = e.argv[2] === 'critter.off'
    return { value: { exitCode: 0, stdout: '', stderr: '' } } as any
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount(BAND)
  expect((await ui.find({ type: 'Button' }))?.text).toBe('● pokemon')
  await ui.press({ key: 'pokemon' })
  expect(ran).toEqual(['herdr-app do critter.off'])
  expect((await ui.find({ type: 'Button' }))?.text).toBe('○ pokemon')
  await ui.press({ key: 'pokemon' })
  expect(ran[1]).toBe('herdr-app do critter.on')
  await ui.unmount()
})
