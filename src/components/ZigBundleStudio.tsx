import React, { useMemo, useState } from 'react';
import { AppState, ZigBundleConfig } from '../types';
import { downloadZigBundleZip, generateZigBundle, GeneratedFile } from '../lib/zigGenerator';
import { Check, Copy, Download, FileCode2, Monitor, Smartphone, Globe, Cpu } from 'lucide-react';

interface ZigBundleStudioProps {
  state: AppState;
  onUpdateZigConfig: (patch: Partial<ZigBundleConfig>) => void;
  onNotify: (msg: string) => void;
}

const GROUP_LABELS: Record<GeneratedFile['group'], { label: string; Icon: React.FC<{ className?: string }> }> = {
  build: { label: 'Build & Manifests', Icon: FileCode2 },
  core: { label: 'Shared Zig Core', Icon: Cpu },
  windows: { label: 'Windows (Raylib)', Icon: Monitor },
  wasm: { label: 'WebAssembly (Mach)', Icon: Globe },
  android: { label: 'Android (NDK / JNI)', Icon: Smartphone },
};

export function ZigBundleStudio({
  state,
  onUpdateZigConfig,
  onNotify,
}: ZigBundleStudioProps) {
  const files = useMemo(() => generateZigBundle(state), [state]);
  const [selectedPath, setSelectedPath] = useState<string>('core/config.zig');
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const selectedFile = files.find((f) => f.path === selectedPath) ?? files[0];
  const cfg = state.zigConfig;

  const grouped = useMemo(() => {
    const order: GeneratedFile['group'][] = ['build', 'core', 'windows', 'wasm', 'android'];
    return order.map((group) => ({
      group,
      items: files.filter((f) => f.group === group),
    }));
  }, [files]);

  const activeFlow =
    state.ivrFlows.find((f) => f.id === state.activeIvrFlowId) ?? state.ivrFlows[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(selectedFile.content);
      setCopied(true);
      onNotify(`Copied ${selectedFile.path} to clipboard.`);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify('Clipboard unavailable in this context.');
    }
  };

  const handleDownloadZip = async () => {
    setDownloading(true);
    try {
      const name = await downloadZigBundleZip(state);
      onNotify(`Downloaded ${name} (${files.length} source files).`);
    } catch {
      onNotify('Failed to generate ZIP archive.');
    } finally {
      setDownloading(false);
    }
  };

  const lines = selectedFile.content.split('\n');

  return (
    <div className="flex flex-col h-full min-h-0 overflow-y-auto p-5 lg:p-6 space-y-5">
      {/* Header & Target Config */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#F1F5F9]">
            Multi-Target Zig Project Bundle
          </h2>
          <p className="text-xs text-[#94A3B8] mt-1">
            Live-synced with {state.skills.length} ACD skills · {state.dispositions.length}{' '}
            dispositions · {activeFlow?.nodes.length ?? 0} nodes from &ldquo;{activeFlow?.name ?? 'Default'}&rdquo;.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadZip}
          disabled={downloading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-60 text-[#0B0F17] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          {downloading ? 'Packaging...' : 'Download Zig Bundle (.zip)'}
        </button>
      </div>

      {/* Config Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3 p-4 bg-[#111827] border border-[#1F2937] rounded-md text-xs">
        <div>
          <label className="block text-[#94A3B8] mb-1">Project Name</label>
          <input
            type="text"
            value={cfg.projectName}
            onChange={(e) => onUpdateZigConfig({ projectName: e.target.value })}
            className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263244] font-mono text-[#F1F5F9]"
          />
        </div>
        <div>
          <label className="block text-[#94A3B8] mb-1">Gateway WebSocket</label>
          <input
            type="text"
            value={cfg.gatewayUrl}
            onChange={(e) => onUpdateZigConfig({ gatewayUrl: e.target.value })}
            className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263244] font-mono text-[#F1F5F9]"
          />
        </div>
        <div>
          <label className="block text-[#94A3B8] mb-1">WASM Backend</label>
          <select
            value={cfg.wasmBackend}
            onChange={(e) =>
              onUpdateZigConfig({
                wasmBackend: e.target.value as ZigBundleConfig['wasmBackend'],
              })
            }
            className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263244] text-[#F1F5F9]"
          >
            <option value="mach_webgpu">Mach Engine (WebGPU)</option>
            <option value="raylib_emscripten">raylib-zig (Emscripten)</option>
          </select>
        </div>
        <div>
          <label className="block text-[#94A3B8] mb-1">Audio Sample Rate</label>
          <select
            value={cfg.sampleRate}
            onChange={(e) =>
              onUpdateZigConfig({
                sampleRate: Number(e.target.value) as 16000 | 48000,
              })
            }
            className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263244] font-mono text-[#F1F5F9]"
          >
            <option value={48000}>48000 Hz (Opus)</option>
            <option value={16000}>16000 Hz (Wideband)</option>
          </select>
        </div>
        <div>
          <label className="block text-[#94A3B8] mb-1">Android Package</label>
          <input
            type="text"
            value={cfg.androidPackageId}
            onChange={(e) => onUpdateZigConfig({ androidPackageId: e.target.value })}
            className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263244] font-mono text-[#F1F5F9]"
          />
        </div>
      </div>

      {/* File Tree + Source Viewer */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)] border border-[#1F2937] rounded-md overflow-hidden min-h-[480px] bg-[#111827]">
        {/* File Tree */}
        <aside className="border-b lg:border-b-0 lg:border-r border-[#1F2937] bg-[#0B0F17] overflow-y-auto p-3 space-y-4">
          {grouped.map(({ group, items }) => {
            const { label, Icon } = GROUP_LABELS[group];
            return (
              <div key={group}>
                <div className="flex items-center gap-1.5 px-2 text-xs font-medium text-[#94A3B8] mb-1">
                  <Icon className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>{label}</span>
                </div>
                <div className="space-y-0.5">
                  {items.map((file) => {
                    const active = file.path === selectedFile.path;
                    const display = file.path.split('/').pop() ?? file.path;
                    return (
                      <button
                        key={file.path}
                        type="button"
                        onClick={() => setSelectedPath(file.path)}
                        className={`w-full text-left px-2.5 py-1.5 rounded font-mono text-xs transition-colors truncate ${
                          active
                            ? 'bg-[#161F30] text-[#FBBF24] border border-[#263244]'
                            : 'text-[#CBD5E1] hover:bg-[#111827] border border-transparent'
                        }`}
                        title={file.path}
                      >
                        {display}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </aside>

        {/* Source Preview */}
        <div className="flex flex-col min-w-0 min-h-0">
          <div className="px-4 py-2.5 border-b border-[#1F2937] bg-[#111827] flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="font-mono text-xs font-medium text-[#F1F5F9] truncate">
                {selectedFile.path}
              </div>
              <div className="text-xs text-[#94A3B8] truncate">{selectedFile.summary}</div>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#0B0F17] hover:bg-[#161F30] border border-[#263244] text-xs text-[#E2E8F0] whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#4ADE80]" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy File'}
            </button>
          </div>

          <div className="flex-1 overflow-auto bg-[#0B0F17] p-4 font-mono text-xs leading-5">
            <table className="w-full border-collapse">
              <tbody>
                {lines.map((line, idx) => (
                  <tr key={idx}>
                    <td className="select-none pr-4 text-right text-[#475569] tabular-nums align-top w-10">
                      {idx + 1}
                    </td>
                    <td className="text-[#E2E8F0] whitespace-pre">{line || ' '}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Compiler Compatibility Note */}
      <div className="p-4 rounded-md bg-[#111827] border border-[#1F2937] text-xs text-[#94A3B8] leading-relaxed">
        <strong className="text-[#E2E8F0] font-semibold">Repository &amp; Toolchain Note:</strong>{' '}
        This repository includes checked-in production sources under <code className="font-mono text-[#CBD5E1]">zig/</code>, the live Express/WebSocket gateway (<code className="font-mono text-[#CBD5E1]">/ws</code>), <code className="font-mono text-[#CBD5E1]">Dockerfile</code>, and a GitHub Actions matrix workflow covering Web, Windows (<code className="font-mono text-[#FBBF24]">raylib-zig</code>), WebAssembly (Mach WebGPU &amp; Emscripten), and Android NDK. Download the bundle above anytime to export updated <code className="font-mono text-[#CBD5E1]">core/config.zig</code> synced with your live skills and IVR flows.
      </div>
    </div>
  );
}
