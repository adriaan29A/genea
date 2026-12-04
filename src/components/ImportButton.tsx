import { useCallback, useRef, useState } from 'react';
import type { UseGeneaImportResult } from '../hooks/useGeneaImport';

/**
 * Import UI: a button that opens a file picker for .gdz files, plus a
 * drag-and-drop overlay for the whole window.
 */
export function ImportButton({ importGedzip, importing, error }: UseGeneaImportResult) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const onPick = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) await importGedzip(file);
      e.target.value = '';
    },
    [importGedzip],
  );

  const onDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const file = e.dataTransfer.files?.[0];
      if (file) await importGedzip(file);
    },
    [importGedzip],
  );

  return (
    <>
      <div
        style={{
          position: 'absolute',
          top: 12,
          left: 12,
          zIndex: 10,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}
      >
        <button
          onClick={() => inputRef.current?.click()}
          disabled={importing}
          style={{
            padding: '8px 14px',
            borderRadius: 8,
            border: '1px solid rgba(255,255,255,0.2)',
            background: 'rgba(30,30,30,0.8)',
            color: '#fff',
            cursor: 'pointer',
            fontSize: 13,
          }}
        >
          {importing ? 'Importing…' : '📂 Import GEDZIP (.gdz)'}
        </button>
        {error && (
          <div style={{ color: '#f87171', fontSize: 12, maxWidth: 240 }}>{error}</div>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept=".gdz,.zip,.ged,.txt"
        style={{ display: 'none' }}
        onChange={onPick}
      />
      {dragging && (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={onDrop}
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 20,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(59,130,246,0.2)',
            border: '3px dashed #3b82f6',
            borderRadius: 12,
            color: '#fff',
            fontSize: 18,
            pointerEvents: 'auto',
          }}
        >
          Drop your .gdz file here
        </div>
      )}
      {/* Window-level drag detection */}
      <div
        style={{ position: 'fixed', inset: 0, zIndex: 5, pointerEvents: 'none' }}
        onDragEnter={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDragging(false);
        }}
      />
    </>
  );
}
