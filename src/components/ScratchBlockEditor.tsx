import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Blocks,
  Flag,
  GripVertical,
  Plus,
  Repeat,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  SCRATCH_CATEGORIES,
  SCRATCH_PALETTE_ITEMS,
  SCRATCH_PRESETS,
  cloneWorkspace,
  createBlock,
  getBlockCategory,
  insertBlockAt,
  moveBlockById,
  moveBlockToContainer,
  removeBlockById,
  updateBlockParams,
  type BlockDropTarget,
  type MotionAction,
  type MotorSide,
  type PinLevel,
  type ScratchBlock,
  type ScratchBlockType,
  type ScratchCategory,
  type ScratchWorkspace,
  type SensorDirection,
  type SensorOperator,
  type SideAction,
} from '../sim/scratchBlocks';

interface ScratchBlockEditorProps {
  workspace: ScratchWorkspace;
  onChangeWorkspace: (next: ScratchWorkspace) => void;
}

type DragPayload =
  | { source: 'palette'; blockType: ScratchBlockType }
  | { source: 'existing'; blockId: string };

const BLOCK_STYLES: Record<
  ScratchCategory,
  {
    bg: string;
    border: string;
    spine: string;
    pill: string;
  }
> = {
  motion: {
    bg: 'bg-[#2563eb]',
    border: 'border-[#60a5fa]',
    spine: 'border-l-[#2563eb]',
    pill: 'bg-[#1d4ed8] border-[#93c5fd]/50 text-white',
  },
  control: {
    bg: 'bg-[#d97706]',
    border: 'border-[#fbbf24]',
    spine: 'border-l-[#d97706]',
    pill: 'bg-[#b45309] border-[#fde68a]/50 text-white',
  },
  pins: {
    bg: 'bg-[#0d9488]',
    border: 'border-[#2dd4bf]',
    spine: 'border-l-[#0d9488]',
    pill: 'bg-[#0f766e] border-[#99f6e4]/50 text-white',
  },
  serial: {
    bg: 'bg-[#7c3aed]',
    border: 'border-[#a78bfa]',
    spine: 'border-l-[#7c3aed]',
    pill: 'bg-[#6d28d9] border-[#ddd6fe]/50 text-white',
  },
};

const PIN_WRITE_OPTIONS = [
  'ENA',
  'IN1',
  'IN2',
  'ENB',
  'IN3',
  'IN4',
  'LED',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  '11',
  '12',
  '13',
  'A0',
];

const PWM_PIN_OPTIONS = ['ENA', 'ENB', '3', '5', '6', '9', '10', '11'];

const NO_SPINNER_CLS =
  '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

function targetKey(t: BlockDropTarget): string {
  return t.kind === 'root' ? `root:${t.branch}` : `nested:${t.parentId}:${t.branch}`;
}

export const ScratchBlockEditor: React.FC<ScratchBlockEditorProps> = ({
  workspace,
  onChangeWorkspace,
}) => {
  const [activeCategory, setActiveCategory] = useState<ScratchCategory>('motion');
  const [activeTarget, setActiveTarget] = useState<BlockDropTarget>({
    kind: 'root',
    branch: 'loop',
  });
  const [presetSelectId, setPresetSelectId] = useState<string>('custom');
  const [dragHoverKey, setDragHoverKey] = useState<string | null>(null);

  const paletteItems = useMemo(
    () => SCRATCH_PALETTE_ITEMS.filter((item) => item.category === activeCategory),
    [activeCategory],
  );

  const handlePaletteAdd = (blockType: ScratchBlockType) => {
    const nextBlock = createBlock(blockType);
    onChangeWorkspace(insertBlockAt(workspace, activeTarget, nextBlock));
    setPresetSelectId('custom');
  };

  const handleDropOnTarget = (e: React.DragEvent, target: BlockDropTarget, index?: number) => {
    e.preventDefault();
    e.stopPropagation();
    setDragHoverKey(null);
    const raw = e.dataTransfer.getData('application/x-beanbot-block');
    if (!raw) return;
    try {
      const payload = JSON.parse(raw) as DragPayload;
      if (payload.source === 'palette') {
        const nextBlock = createBlock(payload.blockType);
        onChangeWorkspace(insertBlockAt(workspace, target, nextBlock, index));
        setActiveTarget(target);
        setPresetSelectId('custom');
      } else if (payload.source === 'existing') {
        onChangeWorkspace(moveBlockToContainer(workspace, payload.blockId, target, index));
        setActiveTarget(target);
        setPresetSelectId('custom');
      }
    } catch {
      // ignore invalid drag payload
    }
  };

  const handleSelectPreset = (id: string) => {
    const preset = SCRATCH_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setPresetSelectId(id);
    onChangeWorkspace(cloneWorkspace(preset.workspace));
    setActiveTarget({ kind: 'root', branch: 'loop' });
  };

  const handleClearAll = () => {
    setPresetSelectId('scratch_empty');
    onChangeWorkspace({ setupBlocks: [], loopBlocks: [] });
    setActiveTarget({ kind: 'root', branch: 'loop' });
  };

  const targetSummary = useMemo(() => {
    if (activeTarget.kind === 'root') {
      return activeTarget.branch === 'setup' ? 'Saat Mulai (setup)' : 'Selamanya (loop)';
    }
    return activeTarget.branch === 'else' ? 'Blok Lainnya (else)' : 'Dalam Blok Kontrol';
  }, [activeTarget]);

  const renderBlockContent = (block: ScratchBlock, pillClass: string) => {
    const stopDrag = (e: React.SyntheticEvent) => {
      e.stopPropagation();
    };

    switch (block.type) {
      case 'move_robot':
        return (
          <div className="flex flex-wrap items-center gap-1 text-[10.5px] font-medium text-white">
            <span>Gerak</span>
            <select
              aria-label="Arah gerak robot"
              value={block.action ?? 'forward'}
              onMouseDown={stopDrag}
              onChange={(e) =>
                onChangeWorkspace(
                  updateBlockParams(workspace, block.id, { action: e.target.value as MotionAction }),
                )
              }
              className={`rounded-full border px-1.5 py-0 text-[10px] font-semibold focus:outline-none cursor-pointer ${pillClass}`}
            >
              <option value="forward" className="bg-[#0e1518] text-white">Maju</option>
              <option value="backward" className="bg-[#0e1518] text-white">Mundur</option>
              <option value="left" className="bg-[#0e1518] text-white">Belok Kiri</option>
              <option value="right" className="bg-[#0e1518] text-white">Belok Kanan</option>
              <option value="stop" className="bg-[#0e1518] text-white">Stop</option>
            </select>
            {(block.action ?? 'forward') !== 'stop' && (
              <>
                <span>PWM</span>
                <input
                  aria-label="Nilai PWM gerak"
                  type="number"
                  min={0}
                  max={255}
                  value={block.pwm ?? 170}
                  onMouseDown={stopDrag}
                  onChange={(e) =>
                    onChangeWorkspace(
                      updateBlockParams(workspace, block.id, {
                        pwm: Math.max(0, Math.min(255, Number(e.target.value) || 0)),
                      }),
                    )
                  }
                  className={`w-10 rounded-full border px-1 py-0 text-center text-[10px] font-mono font-semibold focus:outline-none ${NO_SPINNER_CLS} ${pillClass}`}
                />
              </>
            )}
          </div>
        );

      case 'motor_side':
        return (
          <div className="flex flex-wrap items-center gap-1 text-[10.5px] font-medium text-white">
            <span>Motor</span>
            <select
              aria-label="Pilih sisi motor"
              value={block.side ?? 'left'}
              onMouseDown={stopDrag}
              onChange={(e) =>
                onChangeWorkspace(
                  updateBlockParams(workspace, block.id, { side: e.target.value as MotorSide }),
                )
              }
              className={`rounded-full border px-1.5 py-0 text-[10px] font-semibold focus:outline-none cursor-pointer ${pillClass}`}
            >
              <option value="left" className="bg-[#0e1518] text-white">Kiri</option>
              <option value="right" className="bg-[#0e1518] text-white">Kanan</option>
            </select>
            <select
              aria-label="Arah motor sisi"
              value={block.sideAction ?? 'forward'}
              onMouseDown={stopDrag}
              onChange={(e) =>
                onChangeWorkspace(
                  updateBlockParams(workspace, block.id, {
                    sideAction: e.target.value as SideAction,
                  }),
                )
              }
              className={`rounded-full border px-1.5 py-0 text-[10px] font-semibold focus:outline-none cursor-pointer ${pillClass}`}
            >
              <option value="forward" className="bg-[#0e1518] text-white">Maju</option>
              <option value="backward" className="bg-[#0e1518] text-white">Mundur</option>
              <option value="stop" className="bg-[#0e1518] text-white">Stop</option>
            </select>
            {(block.sideAction ?? 'forward') !== 'stop' && (
              <input
                aria-label="PWM motor sisi"
                type="number"
                min={0}
                max={255}
                value={block.pwm ?? 170}
                onMouseDown={stopDrag}
                onChange={(e) =>
                  onChangeWorkspace(
                    updateBlockParams(workspace, block.id, {
                      pwm: Math.max(0, Math.min(255, Number(e.target.value) || 0)),
                    }),
                  )
                }
                className={`w-10 rounded-full border px-1 py-0 text-center text-[10px] font-mono font-semibold focus:outline-none ${NO_SPINNER_CLS} ${pillClass}`}
              />
            )}
          </div>
        );

      case 'delay_ms':
        return (
          <div className="flex items-center gap-1 text-[10.5px] font-medium text-white">
            <span>Tunggu</span>
            <input
              aria-label="Durasi tunggu milidetik"
              type="number"
              min={0}
              max={30000}
              step={50}
              value={block.ms ?? 1000}
              onMouseDown={stopDrag}
              onChange={(e) =>
                onChangeWorkspace(
                  updateBlockParams(workspace, block.id, {
                    ms: Math.max(0, Math.min(30000, Number(e.target.value) || 0)),
                  }),
                )
              }
              className={`w-12 rounded-full border px-1 py-0 text-center text-[10px] font-mono font-semibold focus:outline-none ${NO_SPINNER_CLS} ${pillClass}`}
            />
            <span>ms</span>
          </div>
        );

      case 'repeat_times':
        return (
          <div className="flex items-center gap-1 text-[10.5px] font-semibold text-white">
            <span>Ulangi</span>
            <input
              aria-label="Jumlah pengulangan"
              type="number"
              min={1}
              max={100}
              value={block.count ?? 4}
              onMouseDown={stopDrag}
              onChange={(e) =>
                onChangeWorkspace(
                  updateBlockParams(workspace, block.id, {
                    count: Math.max(1, Math.min(100, Number(e.target.value) || 1)),
                  }),
                )
              }
              className={`w-9 rounded-full border px-1 py-0 text-center text-[10px] font-mono font-semibold focus:outline-none ${NO_SPINNER_CLS} ${pillClass}`}
            />
            <span>kali</span>
          </div>
        );

      case 'if_sensor':
        return (
          <div className="flex flex-wrap items-center gap-1 text-[10.5px] font-semibold text-white">
            <span>Jika Jarak</span>
            <select
              aria-label="Pilih sensor ultrasonik"
              value={block.sensor ?? 'front'}
              onMouseDown={stopDrag}
              onChange={(e) =>
                onChangeWorkspace(
                  updateBlockParams(workspace, block.id, {
                    sensor: e.target.value as SensorDirection,
                  }),
                )
              }
              className={`rounded-full border px-1.5 py-0 text-[10px] font-semibold focus:outline-none cursor-pointer ${pillClass}`}
            >
              <option value="front" className="bg-[#0e1518] text-white">Depan</option>
              <option value="left" className="bg-[#0e1518] text-white">Kiri</option>
              <option value="right" className="bg-[#0e1518] text-white">Kanan</option>
            </select>
            <select
              aria-label="Operator perbandingan sensor"
              value={block.op ?? '<'}
              onMouseDown={stopDrag}
              onChange={(e) =>
                onChangeWorkspace(
                  updateBlockParams(workspace, block.id, { op: e.target.value as SensorOperator }),
                )
              }
              className={`rounded-full border px-1.5 py-0 text-[10px] font-mono font-bold focus:outline-none cursor-pointer ${pillClass}`}
            >
              <option value="<" className="bg-[#0e1518] text-white">&lt;</option>
              <option value=">" className="bg-[#0e1518] text-white">&gt;</option>
            </select>
            <input
              aria-label="Batas jarak cm"
              type="number"
              min={2}
              max={250}
              value={block.cm ?? 30}
              onMouseDown={stopDrag}
              onChange={(e) =>
                onChangeWorkspace(
                  updateBlockParams(workspace, block.id, {
                    cm: Math.max(2, Math.min(250, Number(e.target.value) || 2)),
                  }),
                )
              }
              className={`w-10 rounded-full border px-1 py-0 text-center text-[10px] font-mono font-semibold focus:outline-none ${NO_SPINNER_CLS} ${pillClass}`}
            />
            <span>cm</span>
            <button
              type="button"
              onMouseDown={stopDrag}
              onClick={() =>
                onChangeWorkspace(
                  updateBlockParams(workspace, block.id, { showElse: !block.showElse }),
                )
              }
              title={block.showElse ? 'Sembunyikan cabang Lainnya (else)' : 'Tambah cabang Lainnya (else)'}
              className={`ml-0.5 rounded-full border px-1.5 py-0 text-[9px] font-semibold cursor-pointer ${
                block.showElse
                  ? 'bg-white/25 border-white/60 text-white'
                  : 'bg-black/20 border-white/30 text-amber-100 hover:bg-white/15'
              }`}
            >
              {block.showElse ? '- else' : '+ else'}
            </button>
          </div>
        );

      case 'set_led':
        return (
          <div className="flex items-center gap-1 text-[10.5px] font-medium text-white">
            <span>LED Board (L)</span>
            <select
              aria-label="Level LED Board"
              value={block.level ?? 'HIGH'}
              onMouseDown={stopDrag}
              onChange={(e) =>
                onChangeWorkspace(
                  updateBlockParams(workspace, block.id, { level: e.target.value as PinLevel }),
                )
              }
              className={`rounded-full border px-1.5 py-0 text-[10px] font-mono font-semibold focus:outline-none cursor-pointer ${pillClass}`}
            >
              <option value="HIGH" className="bg-[#0e1518] text-white">HIGH (Nyala)</option>
              <option value="LOW" className="bg-[#0e1518] text-white">LOW (Mati)</option>
            </select>
          </div>
        );

      case 'analog_write':
        return (
          <div className="flex flex-wrap items-center gap-1 text-[10.5px] font-medium text-white">
            <span className="font-mono text-[10px]">analogWrite</span>
            <select
              aria-label="Pin analogWrite"
              value={block.pin ?? 'ENA'}
              onMouseDown={stopDrag}
              onChange={(e) =>
                onChangeWorkspace(updateBlockParams(workspace, block.id, { pin: e.target.value }))
              }
              className={`rounded-full border px-1.5 py-0 text-[10px] font-mono font-semibold focus:outline-none cursor-pointer ${pillClass}`}
            >
              {PWM_PIN_OPTIONS.map((p) => (
                <option key={p} value={p} className="bg-[#0e1518] text-white">
                  {p}
                </option>
              ))}
            </select>
            <input
              aria-label="Nilai PWM analogWrite"
              type="number"
              min={0}
              max={255}
              value={block.pwm ?? 180}
              onMouseDown={stopDrag}
              onChange={(e) =>
                onChangeWorkspace(
                  updateBlockParams(workspace, block.id, {
                    pwm: Math.max(0, Math.min(255, Number(e.target.value) || 0)),
                  }),
                )
              }
              className={`w-10 rounded-full border px-1 py-0 text-center text-[10px] font-mono font-semibold focus:outline-none ${NO_SPINNER_CLS} ${pillClass}`}
            />
          </div>
        );

      case 'digital_write':
        return (
          <div className="flex flex-wrap items-center gap-1 text-[10.5px] font-medium text-white">
            <span className="font-mono text-[10px]">digitalWrite</span>
            <select
              aria-label="Pin digitalWrite"
              value={block.pin ?? 'IN1'}
              onMouseDown={stopDrag}
              onChange={(e) =>
                onChangeWorkspace(updateBlockParams(workspace, block.id, { pin: e.target.value }))
              }
              className={`rounded-full border px-1.5 py-0 text-[10px] font-mono font-semibold focus:outline-none cursor-pointer ${pillClass}`}
            >
              {PIN_WRITE_OPTIONS.map((p) => (
                <option key={p} value={p} className="bg-[#0e1518] text-white">
                  {p}
                </option>
              ))}
            </select>
            <select
              aria-label="Level digitalWrite"
              value={block.level ?? 'HIGH'}
              onMouseDown={stopDrag}
              onChange={(e) =>
                onChangeWorkspace(
                  updateBlockParams(workspace, block.id, { level: e.target.value as PinLevel }),
                )
              }
              className={`rounded-full border px-1.5 py-0 text-[10px] font-mono font-semibold focus:outline-none cursor-pointer ${pillClass}`}
            >
              <option value="HIGH" className="bg-[#0e1518] text-white">HIGH</option>
              <option value="LOW" className="bg-[#0e1518] text-white">LOW</option>
            </select>
          </div>
        );

      case 'serial_println':
        return (
          <div className="flex flex-wrap items-center gap-1 text-[10.5px] font-medium text-white">
            <span className="font-mono text-[10px]">Serial.println</span>
            <input
              aria-label="Teks Serial Monitor"
              type="text"
              value={block.text ?? ''}
              onMouseDown={stopDrag}
              onChange={(e) =>
                onChangeWorkspace(updateBlockParams(workspace, block.id, { text: e.target.value }))
              }
              className={`w-36 max-w-full rounded-full border px-2 py-0 text-[10px] font-mono focus:outline-none ${pillClass}`}
            />
          </div>
        );

      case 'serial_sensor':
        return (
          <div className="flex items-center gap-1 text-[10.5px] font-medium text-white">
            <span>Serial Jarak</span>
            <select
              aria-label="Sensor yang dicetak ke Serial"
              value={block.sensor ?? 'front'}
              onMouseDown={stopDrag}
              onChange={(e) =>
                onChangeWorkspace(
                  updateBlockParams(workspace, block.id, {
                    sensor: e.target.value as SensorDirection,
                  }),
                )
              }
              className={`rounded-full border px-1.5 py-0 text-[10px] font-semibold focus:outline-none cursor-pointer ${pillClass}`}
            >
              <option value="front" className="bg-[#0e1518] text-white">Depan</option>
              <option value="left" className="bg-[#0e1518] text-white">Kiri</option>
              <option value="right" className="bg-[#0e1518] text-white">Kanan</option>
            </select>
          </div>
        );
    }
  };

  const renderDropSlot = (target: BlockDropTarget, emptyText: string) => {
    const k = targetKey(target);
    const isTargeted = targetKey(activeTarget) === k;
    const isDragOver = dragHoverKey === k;
    return (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragHoverKey(k);
        }}
        onDragLeave={() => {
          if (dragHoverKey === k) setDragHoverKey(null);
        }}
        onDrop={(e) => handleDropOnTarget(e, target)}
        className={`flex items-center justify-between gap-2 rounded-md border border-dashed px-2 py-1 text-[9.5px] transition-colors ${
          isDragOver
            ? 'border-[#5eead4] bg-[#00979D]/25 text-[#5eead4]'
            : isTargeted
              ? 'border-[#00979D]/70 bg-[#00979D]/10 text-[#5eead4]'
              : 'border-white/15 bg-black/20 text-slate-400 hover:border-white/30'
        }`}
      >
        <span className="truncate">{emptyText}</span>
        <button
          type="button"
          onClick={() => setActiveTarget(target)}
          title="Pilih lokasi ini sebagai target tambah blok"
          className={`flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[9px] font-semibold cursor-pointer shrink-0 ${
            isTargeted
              ? 'bg-[#00979D] text-slate-950'
              : 'bg-white/10 text-slate-200 hover:bg-white/20'
          }`}
        >
          <Plus className="h-2.5 w-2.5" />
          <span>{isTargeted ? 'Target' : 'Pilih'}</span>
        </button>
      </div>
    );
  };

  const renderBlockList = (
    blocks: ScratchBlock[],
    parentTarget: BlockDropTarget,
  ): React.ReactNode => {
    return (
      <div className="space-y-1">
        {blocks.map((block, index) => {
          const cat = getBlockCategory(block.type);
          const style = BLOCK_STYLES[cat];
          const isContainer = block.type === 'repeat_times' || block.type === 'if_sensor';
          const thenTarget: BlockDropTarget = {
            kind: 'nested',
            parentId: block.id,
            branch: 'then',
          };
          const elseTarget: BlockDropTarget = {
            kind: 'nested',
            parentId: block.id,
            branch: 'else',
          };

          return (
            <div
              key={block.id}
              data-testid={`scratch-block-${block.type}`}
              draggable
              onDragStart={(e) => {
                e.stopPropagation();
                const payload: DragPayload = { source: 'existing', blockId: block.id };
                e.dataTransfer.setData('application/x-beanbot-block', JSON.stringify(payload));
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onDrop={(e) => handleDropOnTarget(e, parentTarget, index)}
              className="group relative"
            >
              {/* Classic Scratch Puzzle Tab / Notch Header */}
              <div
                className={`relative flex items-center justify-between gap-1 px-1.5 py-1.5 border ${style.bg} ${style.border} ${
                  isContainer ? 'rounded-t-lg rounded-br-lg' : 'rounded-lg'
                } shadow-sm cursor-grab active:cursor-grabbing`}
              >
                {/* Scratch top puzzle notch */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-[1px] left-3 h-[3px] w-4 rounded-b-sm bg-[#0b1216]/75"
                />

                <div className="flex items-center gap-1 min-w-0 flex-1">
                  <GripVertical className="h-3 w-3 text-white/50 shrink-0" />
                  {renderBlockContent(block, style.pill)}
                </div>

                <div className="flex items-center gap-0.5 shrink-0 opacity-80 group-hover:opacity-100">
                  <button
                    type="button"
                    aria-label="Geser blok ke atas"
                    disabled={index === 0}
                    onClick={() => onChangeWorkspace(moveBlockById(workspace, block.id, 'up'))}
                    className={`p-0.5 rounded hover:bg-black/20 ${
                      index === 0 ? 'text-white/25 cursor-not-allowed' : 'text-white cursor-pointer'
                    }`}
                  >
                    <ArrowUp className="h-2.5 w-2.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Geser blok ke bawah"
                    disabled={index === blocks.length - 1}
                    onClick={() => onChangeWorkspace(moveBlockById(workspace, block.id, 'down'))}
                    className={`p-0.5 rounded hover:bg-black/20 ${
                      index === blocks.length - 1
                        ? 'text-white/25 cursor-not-allowed'
                        : 'text-white cursor-pointer'
                    }`}
                  >
                    <ArrowDown className="h-2.5 w-2.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Hapus blok"
                    onClick={() => {
                      onChangeWorkspace(removeBlockById(workspace, block.id));
                      setPresetSelectId('custom');
                    }}
                    className="p-0.5 rounded text-white/80 hover:text-rose-200 hover:bg-black/25 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>

              {/* C-Block Inner Nesting Spine & Branches */}
              {isContainer && (
                <div className={`border-l-[8px] ${style.spine} pl-1.5 py-1.5 space-y-1 bg-black/15`}>
                  {renderBlockList(block.children ?? [], thenTarget)}
                  {renderDropSlot(
                    thenTarget,
                    (block.children?.length ?? 0) === 0
                      ? 'Drop / tambah blok di sini...'
                      : '+ Tambah blok di dalam',
                  )}

                  {block.type === 'if_sensor' && block.showElse && (
                    <>
                      <div
                        className={`-ml-2 rounded-r-md px-2 py-0.5 text-[10px] font-semibold text-white ${style.bg}`}
                      >
                        Lainnya (else)
                      </div>
                      {renderBlockList(block.elseChildren ?? [], elseTarget)}
                      {renderDropSlot(
                        elseTarget,
                        (block.elseChildren?.length ?? 0) === 0
                          ? 'Drop / tambah blok else...'
                          : '+ Tambah blok else',
                      )}
                    </>
                  )}

                  {/* Bottom closing arm of Scratch C-block */}
                  <div
                    className={`-ml-2 h-2.5 w-28 rounded-b-md border-b border-r ${style.bg} ${style.border}`}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div
      data-testid="scratch-block-editor"
      className="flex-1 min-h-[210px] flex overflow-hidden bg-[#0b1216]"
    >
      {/* Left Scratch Category + Block Palette */}
      <div className="w-[144px] sm:w-[154px] shrink-0 flex flex-col border-r border-white/10 bg-[#090f13]">
        <div className="grid grid-cols-2 gap-1 p-1.5 border-b border-white/10">
          {SCRATCH_CATEGORIES.map((cat) => {
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                data-testid={`scratch-cat-${cat.id}`}
                onClick={() => setActiveCategory(cat.id)}
                className={`flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-white/12 text-white border border-white/25'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-white/5 border border-transparent'
                }`}
              >
                <span className={`h-2 w-2 rounded-full shrink-0 ${cat.dotClass}`} />
                <span className="truncate">{cat.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto cyprox-scroll p-1.5 space-y-1.5">
          <div className="text-[9px] text-slate-500 px-0.5 leading-tight">
            Klik atau drag blok ke kanan:
          </div>
          {paletteItems.map((item) => {
            const style = BLOCK_STYLES[item.category];
            return (
              <button
                key={item.type}
                type="button"
                draggable
                data-testid={`scratch-palette-${item.type}`}
                onDragStart={(e) => {
                  const payload: DragPayload = { source: 'palette', blockType: item.type };
                  e.dataTransfer.setData('application/x-beanbot-block', JSON.stringify(payload));
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                onClick={() => handlePaletteAdd(item.type)}
                title={item.hint}
                className={`relative w-full text-left rounded-lg border px-2 py-1.5 ${style.bg} ${style.border} text-white shadow-sm hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer`}
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-[1px] left-2.5 h-[3px] w-3.5 rounded-b-sm bg-[#090f13]/75"
                />
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-semibold leading-tight">{item.label}</span>
                  <Plus className="h-3 w-3 text-white/80 shrink-0" />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Scratch Workspace Canvas */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Workspace Toolbar: Presets + Target indicator + Clear */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 bg-[#0e171c] border-b border-white/10 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <Blocks className="h-3.5 w-3.5 text-[#5eead4] shrink-0" />
            <select
              aria-label="Pilih Contoh Blok Scratch"
              data-testid="scratch-preset-select"
              value={presetSelectId}
              onChange={(e) => handleSelectPreset(e.target.value)}
              className="max-w-[165px] rounded bg-[#142228] border border-white/15 px-1.5 py-0.5 text-[10px] text-slate-100 focus:outline-none focus:border-[#00979D] cursor-pointer"
            >
              <option value="custom" disabled className="bg-[#0e1518] text-slate-400">
                -- Contoh Blok --
              </option>
              {SCRATCH_PRESETS.map((p) => (
                <option key={p.id} value={p.id} className="bg-[#0e1518] text-slate-100">
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="hidden sm:inline text-[9.5px] text-[#5eead4] bg-[#00979D]/15 border border-[#00979D]/35 rounded px-1.5 py-0.5">
              Target: {targetSummary}
            </span>
            <button
              type="button"
              onClick={handleClearAll}
              title="Kosongkan semua blok"
              aria-label="Kosongkan Blok Scratch"
              className="flex items-center gap-1 rounded bg-[#142228] border border-white/15 px-1.5 py-0.5 text-[9.5px] text-slate-300 hover:text-rose-300 hover:border-rose-400/40 transition-colors cursor-pointer"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              <span>Clear</span>
            </button>
          </div>
        </div>

        {/* Hat Blocks Canvas (Setup + Loop) */}
        <div className="flex-1 overflow-y-auto cyprox-scroll p-2.5 space-y-3 bg-[radial-gradient(rgba(94,234,212,0.12)_1px,transparent_1px)] bg-[length:14px_14px]">
          {/* Hat Block 1: Saat Mulai (setup) */}
          <div className="space-y-1">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragHoverKey('root:setup');
              }}
              onDrop={(e) => handleDropOnTarget(e, { kind: 'root', branch: 'setup' }, 0)}
              className="inline-flex items-center gap-1.5 rounded-t-2xl rounded-br-lg bg-[#ca8a04] border border-[#facc15] px-3 py-1 text-[10.5px] font-bold text-slate-950 shadow"
            >
              <Flag className="h-3 w-3 stroke-[2.5]" />
              <span>Saat Mulai (setup)</span>
            </div>
            <div className="pl-2 space-y-1 border-l-2 border-[#ca8a04]/45">
              {renderBlockList(workspace.setupBlocks, { kind: 'root', branch: 'setup' })}
              {renderDropSlot(
                { kind: 'root', branch: 'setup' },
                workspace.setupBlocks.length === 0
                  ? 'Drop atau tambah blok setup...'
                  : '+ Tambah ke setup',
              )}
            </div>
          </div>

          {/* Hat Block 2: Selamanya (loop) */}
          <div className="space-y-1">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragHoverKey('root:loop');
              }}
              onDrop={(e) => handleDropOnTarget(e, { kind: 'root', branch: 'loop' }, 0)}
              className="inline-flex items-center gap-1.5 rounded-t-2xl rounded-br-lg bg-[#059669] border border-[#34d399] px-3 py-1 text-[10.5px] font-bold text-slate-950 shadow"
            >
              <Repeat className="h-3 w-3 stroke-[2.5]" />
              <span>Selamanya (loop)</span>
            </div>
            <div className="pl-2 space-y-1 border-l-2 border-[#059669]/45">
              {renderBlockList(workspace.loopBlocks, { kind: 'root', branch: 'loop' })}
              {renderDropSlot(
                { kind: 'root', branch: 'loop' },
                workspace.loopBlocks.length === 0
                  ? 'Drop atau tambah blok loop...'
                  : '+ Tambah ke loop',
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
