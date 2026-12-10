import { useCallback, useState } from 'react';

/**
 * Import UI: a button that opens the shared file picker for .gdz files, plus a
 * drag-and-drop overlay for the whole window.
 *
 * The file input itself lives in App (passed via onOpenPicker) so the context
 * menu can trigger the same picker.
 */
export function ImportButton({
  onOpenPicker,
  importGedzip,
  loadBourbon,
  loadCanter,
  loadKennedy,
  importing,
  error,
}: {
  onOpenPicker: () => void;
  importGedzip: (file: File) => Promise<boolean>;
  loadBourbon: () => void;
  loadCanter: () => void;
  loadKennedy: () => void;
  importing: boolean;
  error: string | null;
}) {
  const [dragging, setDragging] = useState(false);

  const onDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const file = e.dataTransfer.files?.[0];
      if (file) await importGedzip(file);
    },
    [importGedzip],
  );

  const buttonStyle: React.CSSProperties = {
    padding: '8px 14px',
    borderRadius: 8,
    border: '1px solid rgba(255,255,255,0.2)',
    background: 'rgba(30,30,30,0.8)',
    color: '#fff',
    cursor: 'pointer',
    fontSize: 13,
  };

  return (
    <>
      <div
        style={{
          position: 'absolute',
          top: 12,
          left: 12,
          zIndex: 10,
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
        }}
      >
        <button onClick={onOpenPicker} disabled={importing} style={buttonStyle}>
          {importing ? 'Importing…' : '📂 Import GEDZIP (.gdz)'}
        </button>
        <button onClick={loadBourbon} disabled={importing} style={buttonStyle}>
          👑 Load Bourbon Tree
        </button>
        <button onClick={loadCanter} disabled={importing} style={buttonStyle}>
          🌳 Load Canter Tree
        </button>
        <button onClick={loadKennedy} disabled={importing} style={buttonStyle}>
          🚀 Load Kennedy Tree
        </button>
        {error && (
          <div style={{ color: '#f87171', fontSize: 12, maxWidth: 240 }}>{error}</div>
        )}
      </div>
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
