import GUI from 'lil-gui';
import { exportTuning, importTuning } from '../config/configIO';
import { NAMED_CONFIGS, TUNING_META, assignTuning, cloneTuning, type Tuning, type TuningGroup } from '../config/tuning';

export interface TuningPanelOptions {
  tuning: Tuning;
  debug: { enabled: boolean };
  /** Called after any change (slider, preset, import). Used to save and to refresh the HUD. */
  onChange: () => void;
  /** Called when "Forget saved settings" is pressed. */
  onForget: () => void;
  savedOnLoad: boolean;
}

export interface TuningPanel {
  gui: GUI;
  /** Re-read every slider from the tuning object (after outside changes such as difficulty presets). */
  refresh: () => void;
}

/**
 * Live tuning panel (lil-gui). Every slider edits the shared Tuning object in place,
 * so changes take effect on the very next simulation step.
 */
export function createTuningPanel(opts: TuningPanelOptions): TuningPanel {
  const { tuning } = opts;
  const gui = new GUI({ title: 'Physics tuning' });
  const refresh = () => {
    for (const c of gui.controllersRecursive()) c.updateDisplay();
  };

  const presets = gui.addFolder('Saved configurations');
  const presetState = { config: NAMED_CONFIGS[0].id };
  const options = Object.fromEntries(NAMED_CONFIGS.map((c) => [c.label, c.id]));
  presets.add(presetState, 'config', options).name('Configuration');
  presets
    .add(
      {
        load: () => {
          const named = NAMED_CONFIGS.find((c) => c.id === presetState.config);
          if (!named) return;
          assignTuning(tuning, cloneTuning(named.tuning));
          refresh();
          opts.onChange();
        },
      },
      'load',
    )
    .name('Load selected configuration');
  presets.add({ exportConfig: () => openDialog('export', tuning, refresh, opts.onChange) }, 'exportConfig').name('Show / export current settings');
  presets.add({ importConfig: () => openDialog('import', tuning, refresh, opts.onChange) }, 'importConfig').name('Apply saved settings');
  presets
    .add({ forget: () => opts.onForget() }, 'forget')
    .name('Forget browser-saved settings');
  const note = document.createElement('div');
  note.className = 'panel-note';
  note.textContent = opts.savedOnLoad
    ? 'Settings auto-save in this browser. Restored your last session.'
    : 'Settings auto-save in this browser.';
  presets.$children.prepend(note);

  for (const group of Object.keys(TUNING_META) as TuningGroup[]) {
    const meta = TUNING_META[group];
    const folder = gui.addFolder(meta.label);
    folder.close();
    const params = meta.params as Record<string, { label: string; min: number; max: number; step: number; unit: string; description: string }>;
    for (const [key, p] of Object.entries(params)) {
      const c = folder
        .add(tuning[group] as Record<string, number>, key, p.min, p.max, p.step)
        .name(p.unit ? `${p.label} (${p.unit})` : p.label)
        .onChange(() => opts.onChange());
      c.domElement.title = p.description;
    }
  }

  const tools = gui.addFolder('Tools');
  tools.add(opts.debug, 'enabled').name('Debug overlay');

  // Start collapsed so the panel does not cover the rink.
  gui.close();
  return { gui, refresh };
}

/** Export/import dialog defined in index.html. */
function openDialog(mode: 'export' | 'import', tuning: Tuning, refresh: () => void, onChange: () => void): void {
  const dialog = document.getElementById('config-dialog') as HTMLDialogElement;
  const title = document.getElementById('config-title')!;
  const help = document.getElementById('config-help')!;
  const text = document.getElementById('config-text') as HTMLTextAreaElement;
  const status = document.getElementById('config-status')!;
  const copyBtn = document.getElementById('config-copy') as HTMLButtonElement;
  const applyBtn = document.getElementById('config-apply') as HTMLButtonElement;

  status.textContent = '';
  if (mode === 'export') {
    title.textContent = 'Current settings';
    help.textContent = 'Copy this text and save it (for example, in docs/playtest-log.md) to keep or share a configuration.';
    text.value = exportTuning(tuning);
    text.readOnly = true;
    copyBtn.hidden = false;
    applyBtn.hidden = true;
  } else {
    title.textContent = 'Apply saved settings';
    help.textContent = 'Paste previously exported settings, then press Apply. Settings not included keep their current values.';
    text.value = '';
    text.readOnly = false;
    copyBtn.hidden = true;
    applyBtn.hidden = false;
  }

  copyBtn.onclick = async () => {
    text.select();
    try {
      await navigator.clipboard.writeText(text.value);
      status.textContent = 'Copied to clipboard.';
    } catch {
      status.textContent = 'Could not access the clipboard. The text is selected; press Cmd+C (Ctrl+C) to copy.';
    }
  };

  applyBtn.onclick = () => {
    const result = importTuning(text.value, tuning);
    if (!result.ok) {
      status.textContent = result.error ?? 'Could not apply settings.';
      return;
    }
    assignTuning(tuning, result.tuning);
    refresh();
    onChange();
    status.textContent = result.warnings.length ? `Applied with notes: ${result.warnings.join(' ')}` : 'Settings applied.';
  };

  dialog.showModal();
  if (mode === 'import') text.focus();
}
