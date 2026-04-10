import { useState, useEffect, useRef, useCallback } from 'react';
import Head from 'next/head';

// ─────────────────────────────────────────────
// CONSTANTS
// ─────────────────────────────────────────────

// Sensible defaults for a family with a vegetarian wife, meat-eating husband, and 2-year-old
const DEFAULT_ESSENTIALS = [
  { id: 'e_milk',    name: 'milk',       icon: '🥛', category: 'dairy' },
  { id: 'e_eggs',    name: 'eggs',       icon: '🥚', category: 'dairy' },
  { id: 'e_bread',   name: 'bread',      icon: '🍞', category: 'bakery' },
  { id: 'e_butter',  name: 'butter',     icon: '🧈', category: 'dairy' },
  { id: 'e_grapes',  name: 'grapes',     icon: '🍇', category: 'produce' },
  { id: 'e_banana',  name: 'bananas',    icon: '🍌', category: 'produce' },
  { id: 'e_apples',  name: 'apples',     icon: '🍎', category: 'produce' },
  { id: 'e_yoghurt', name: 'yoghurt',    icon: '🥣', category: 'dairy' },
  { id: 'e_cheese',  name: 'cheese',     icon: '🧀', category: 'dairy' },
  { id: 'e_onions',  name: 'onions',     icon: '🧅', category: 'produce' },
  { id: 'e_garlic',  name: 'garlic',     icon: '🧄', category: 'produce' },
  { id: 'e_pasta',   name: 'pasta',      icon: '🍝', category: 'pantry' },
  { id: 'e_rice',    name: 'rice',       icon: '🍚', category: 'pantry' },
  { id: 'e_oiloil',  name: 'olive oil',  icon: '🫒', category: 'condiments' },
  { id: 'e_tomate',  name: 'tomatoes',   icon: '🍅', category: 'produce' },
];

// Check if an essential is present in the current pantry (fuzzy name match)
function isEssentialInPantry(essential, pantry) {
  const eName = essential.name.toLowerCase();
  return pantry.some(item => {
    const iName = item.name.toLowerCase();
    return iName.includes(eName) || eName.includes(iName);
  });
}

const CATEGORY_META = {
  produce:    { icon: '🥦', label: 'Produce' },
  dairy:      { icon: '🥛', label: 'Dairy & Eggs' },
  meat:       { icon: '🥩', label: 'Meat & Poultry' },
  seafood:    { icon: '🐟', label: 'Seafood' },
  pantry:     { icon: '🫙', label: 'Pantry Staples' },
  condiments: { icon: '🧴', label: 'Condiments & Sauces' },
  beverages:  { icon: '🥤', label: 'Beverages' },
  frozen:     { icon: '🧊', label: 'Frozen' },
  bakery:     { icon: '🍞', label: 'Bakery' },
  baby:       { icon: '👶', label: 'Baby & Toddler' },
  other:      { icon: '📦', label: 'Other' },
};

// ─────────────────────────────────────────────
// UTILITY: compress image before upload
// ─────────────────────────────────────────────

function compressImage(file, maxWidth = 1200, quality = 0.82) {
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        let w = img.width, h = img.height;
        if (w > maxWidth) { h = Math.round(h * maxWidth / w); w = maxWidth; }
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        canvas.toBlob(blob => {
          const r2 = new FileReader();
          r2.onloadend = () => resolve(r2.result.split(',')[1]);
          r2.readAsDataURL(blob);
        }, 'image/jpeg', quality);
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

// ─────────────────────────────────────────────
// TOAST
// ─────────────────────────────────────────────

function Toast({ message, onDone }) {
  useEffect(() => {
    const t = setTimeout(onDone, 3000);
    return () => clearTimeout(t);
  }, [onDone]);
  return <div className="toast">{message}</div>;
}

// ─────────────────────────────────────────────
// SETUP MODAL
// ─────────────────────────────────────────────

function SetupModal({ onSave }) {
  const [code, setCode] = useState('');
  return (
    <div className="modal-overlay">
      <div className="modal-sheet">
        <div className="modal-handle" />
        <div className="modal-title">🥦 Welcome to Pantry Pal</div>
        <p className="modal-subtitle">
          Create a household code that you and your wife both use — this keeps your pantry and shopping list in sync across both phones.
        </p>
        <label className="form-label" htmlFor="hcode">Your Household Code</label>
        <input
          id="hcode"
          className="form-input"
          type="text"
          placeholder="E.G. MCGOLDRICK"
          value={code}
          onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          maxLength={16}
          autoFocus
        />
        <p className="form-hint">
          💡 Pick any word — both of you use the same code to share data.
        </p>
        <button
          className="btn btn-primary"
          onClick={() => code.trim() && onSave(code.trim())}
          disabled={code.trim().length < 3}
        >
          Let's Go →
        </button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// SCAN TAB
// ─────────────────────────────────────────────

function ScanTab({ pantry, onScanComplete, onReceiptScanned, spendHistory, showToast }) {
  const [scanning, setScanning] = useState(false);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const fridgeRef = useRef(null);
  const pantryRef = useRef(null);

  async function handlePhoto(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    setPreview(URL.createObjectURL(file));
    setResult(null);
    setError(null);
    setScanning(true);

    try {
      const b64 = await compressImage(file);
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: b64 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Scan failed');
      setResult(data.ingredients);
    } catch (err) {
      setError(err.message || 'Could not analyse the image. Please try again.');
    } finally {
      setScanning(false);
      if (fridgeRef.current) fridgeRef.current.value = '';
      if (pantryRef.current) pantryRef.current.value = '';
    }
  }

  function removeItem(id) {
    setResult(prev => prev.filter(i => i.id !== id));
  }

  function save() {
    if (!result?.length) return;
    onScanComplete(result);
    setResult(null);
    setPreview(null);
  }

  const lastDate = pantry.length > 0
    ? new Date(Math.max(...pantry.map(i => new Date(i.addedAt)))).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
    : null;

  return (
    <div className="tab-content">
      <div className="scan-hero">
        <h2 className="scan-title">Scan Your Kitchen</h2>
        <p className="scan-subtitle">Photo your fridge or pantry and we'll figure out what you have</p>

        <div className="scan-buttons-row">
          {/* Fridge */}
          <div style={{ textAlign: 'center' }}>
            <div className="camera-button-wrapper">
              <div className="camera-btn">
                <span className="camera-btn-icon">🧊</span>
                <span className="camera-btn-label-text">Tap to scan</span>
              </div>
              <input ref={fridgeRef} type="file" accept="image/*" capture="environment" onChange={handlePhoto} />
            </div>
            <p className="scan-btn-caption">Fridge</p>
          </div>

          {/* Pantry */}
          <div style={{ textAlign: 'center' }}>
            <div className="camera-button-wrapper">
              <div className="camera-btn camera-btn-pantry">
                <span className="camera-btn-icon">🫙</span>
                <span className="camera-btn-label-text">Tap to scan</span>
              </div>
              <input ref={pantryRef} type="file" accept="image/*" capture="environment" onChange={handlePhoto} />
            </div>
            <p className="scan-btn-caption">Pantry</p>
          </div>
        </div>

        {lastDate && (
          <p className="scan-last-updated">
            Last updated {lastDate} · {pantry.length} items tracked
          </p>
        )}
      </div>

      {/* Preview */}
      {preview && (
        <div className="scan-preview">
          <img src={preview} alt="Scan" />
          {scanning && (
            <div className="scan-overlay">
              <div style={{ textAlign: 'center' }}>
                <div className="spinner" style={{ borderColor: 'rgba(255,255,255,0.25)', borderTopColor: 'white', margin: '0 auto 12px' }} />
                <div>Identifying ingredients...</div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="card mb-12" style={{ background: '#FFF1F1', color: '#B91C1C' }}>
          ⚠️ {error}
        </div>
      )}

      {/* Results */}
      {result && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 17 }}>Found {result.length} items</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Tap ✕ to remove anything wrong</div>
            </div>
          </div>
          <div className="ingredient-grid">
            {result.map(item => (
              <div key={item.id} className="ingredient-chip">
                <span className="chip-emoji">{item.icon}</span>
                <div className="chip-info">
                  <div className="chip-name">{item.name}</div>
                  <div className="chip-qty">{item.quantity}</div>
                </div>
                <button className="chip-remove" onClick={() => removeItem(item.id)}>✕</button>
              </div>
            ))}
          </div>
          <button className="btn btn-primary mt-12" onClick={save}>
            ✓ Add {result.length} items to Pantry
          </button>
        </div>
      )}

      {/* Tips */}
      {!preview && !result && (
        <div className="tips-card">
          <h4>📸 Tips for a good scan</h4>
          <p>
            • Open the fridge door fully before shooting<br />
            • Good lighting = more accurate results<br />
            • Scan pantry shelves separately<br />
            • Re-scan every few days to stay up to date
          </p>
        </div>
      )}

      {/* Receipt scanner */}
      <ReceiptScanner onReceiptScanned={onReceiptScanned} />

      {/* Spend tracker */}
      <SpendTracker spendHistory={spendHistory} />
    </div>
  );
}

// ─────────────────────────────────────────────
// ESSENTIALS SECTION (inside Pantry tab)
// ─────────────────────────────────────────────

function AddEssentialModal({ onAdd, onClose }) {
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('');
  const QUICK_ICONS = ['🥛','🥚','🍞','🧈','🍇','🍌','🍎','🍊','🥦','🥕','🍅','🧅','🧄','🥩','🐟','🧀','🥣','🍫','☕','🧃','🫒','🍚','🍝','🥫','🧴'];
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-sheet" onClick={e => e.stopPropagation()}>
        <div className="modal-handle" />
        <div className="modal-title" style={{ fontSize: 20 }}>Add Essential</div>
        <p className="modal-subtitle" style={{ marginBottom: 14 }}>Something you always want to have at home</p>
        <label className="form-label">Name</label>
        <input
          className="form-input"
          style={{ textTransform: 'none', letterSpacing: 'normal', fontSize: 16, textAlign: 'left', marginBottom: 14 }}
          type="text"
          placeholder="e.g. grapes, almond milk, sourdough…"
          value={name}
          onChange={e => setName(e.target.value)}
          autoFocus
        />
        <label className="form-label">Icon (tap one)</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
          {QUICK_ICONS.map(em => (
            <button
              key={em}
              onClick={() => setIcon(em)}
              style={{
                fontSize: 24, background: icon === em ? 'var(--green-pale)' : 'var(--bg)',
                border: icon === em ? '2px solid var(--green)' : '2px solid transparent',
                borderRadius: 10, padding: '4px 6px', cursor: 'pointer',
              }}
            >{em}</button>
          ))}
        </div>
        <button
          className="btn btn-primary"
          disabled={!name.trim()}
          onClick={() => {
            onAdd({ id: `e_${Date.now()}`, name: name.trim().toLowerCase(), icon: icon || '📦', category: 'other' });
            onClose();
          }}
        >
          Add to Essentials
        </button>
      </div>
    </div>
  );
}

function EssentialsSection({ essentials, pantry, onAdd, onRemove, onResetDefaults }) {
  const [showAdd, setShowAdd] = useState(false);
  const [showManage, setShowManage] = useState(false);

  const missing = essentials.filter(e => !isEssentialInPantry(e, pantry));
  const stocked = essentials.filter(e =>  isEssentialInPantry(e, pantry));

  return (
    <div style={{ marginBottom: 20 }}>
      {showAdd && <AddEssentialModal onAdd={onAdd} onClose={() => setShowAdd(false)} />}

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <div style={{ fontWeight: 800, fontSize: 18 }}>⭐ Essentials</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-outline btn-sm" onClick={() => setShowManage(!showManage)}>
            {showManage ? 'Done' : 'Manage'}
          </button>
          <button className="btn btn-secondary btn-sm" onClick={() => setShowAdd(true)}>+ Add</button>
        </div>
      </div>

      {/* Missing essentials — the main alert */}
      {missing.length > 0 && (
        <div style={{
          background: '#FFF7ED', border: '1.5px solid #FED7AA',
          borderRadius: 14, padding: '12px 14px', marginBottom: 10,
        }}>
          <div style={{ fontWeight: 700, fontSize: 14, color: '#9A3412', marginBottom: 8 }}>
            ⚠️ Needs topping up ({missing.length})
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
            {missing.map(e => (
              <div key={e.id} style={{
                background: 'white', borderRadius: 20, padding: '5px 12px',
                fontSize: 13, fontWeight: 600, color: '#7C2D12',
                border: '1px solid #FED7AA', display: 'flex', alignItems: 'center', gap: 5,
              }}>
                {e.icon} {e.name}
                {showManage && (
                  <button
                    onClick={() => onRemove(e.id)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9A3412', fontSize: 14, padding: 0, marginLeft: 2 }}
                  >✕</button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* All stocked */}
      {missing.length === 0 && essentials.length > 0 && (
        <div className="info-banner info-banner-success" style={{ marginBottom: 10 }}>
          ✅ All essentials are stocked — you're good to go!
        </div>
      )}

      {/* Stocked essentials (collapsed by default, shown in manage mode) */}
      {stocked.length > 0 && (
        <div style={{ marginBottom: 4 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 7 }}>
            ✓ Stocked ({stocked.length})
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
            {stocked.map(e => (
              <div key={e.id} style={{
                background: 'var(--green-pale)', borderRadius: 20, padding: '5px 12px',
                fontSize: 13, fontWeight: 600, color: 'var(--green-dark)',
                display: 'flex', alignItems: 'center', gap: 5,
              }}>
                {e.icon} {e.name}
                {showManage && (
                  <button
                    onClick={() => onRemove(e.id)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--green)', fontSize: 14, padding: 0, marginLeft: 2 }}
                  >✕</button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {essentials.length === 0 && (
        <div style={{ textAlign: 'center', padding: '16px 0' }}>
          <p style={{ fontSize: 14, color: 'var(--text-muted)', marginBottom: 10 }}>No essentials set yet.</p>
          <button className="btn btn-secondary btn-sm" style={{ width: 'auto', margin: '0 auto' }} onClick={onResetDefaults}>
            Load sensible defaults
          </button>
        </div>
      )}

      {showManage && essentials.length > 0 && (
        <button
          style={{ fontSize: 13, color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer', marginTop: 8, textDecoration: 'underline' }}
          onClick={() => { if (window.confirm('Reset to default essentials list?')) onResetDefaults(); }}
        >
          Reset to defaults
        </button>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────
// PANTRY TAB
// ─────────────────────────────────────────────

function PantryTab({ pantry, essentials, onRemove, onClear, onAddEssential, onRemoveEssential, onResetEssentials }) {
  const categories = [...new Set(pantry.map(i => i.category))];

  return (
    <div className="tab-content">
      {/* Essentials always shown at top */}
      <EssentialsSection
        essentials={essentials}
        pantry={pantry}
        onAdd={onAddEssential}
        onRemove={onRemoveEssential}
        onResetDefaults={onResetEssentials}
      />

      {pantry.length === 0 ? (
        <div className="empty-state" style={{ paddingTop: 24 }}>
          <span className="empty-icon">🥦</span>
          <h3>Pantry is empty</h3>
          <p>Scan your fridge or pantry to start tracking what you have at home</p>
        </div>
      ) : (
        <>
          {/* Summary row */}
          <div className="pantry-summary">
            <div className="summary-card">
              <span className="summary-number">{pantry.length}</span>
              <span className="summary-label">Total items</span>
            </div>
            <div className="summary-card">
              <span className="summary-number">{categories.length}</span>
              <span className="summary-label">Categories</span>
            </div>
            <div className="summary-card">
              <span className="summary-number">{pantry.filter(i => i.category === 'produce').length}</span>
              <span className="summary-label">Fresh items</span>
            </div>
          </div>

          {categories.map(cat => {
            const items = pantry.filter(i => i.category === cat);
            const meta = CATEGORY_META[cat] || CATEGORY_META.other;
            return (
              <div key={cat} className="category-section">
                <div className="category-header">{meta.icon} {meta.label} ({items.length})</div>
                <div className="ingredient-grid">
                  {items.map(item => (
                    <div key={item.id} className="ingredient-chip">
                      <span className="chip-emoji">{item.icon}</span>
                      <div className="chip-info">
                        <div className="chip-name">{item.name}</div>
                        <div className="chip-qty">{item.quantity}</div>
                      </div>
                      <button className="chip-remove" onClick={() => onRemove(item.id)}>✕</button>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          <button
            className="btn btn-outline mt-8"
            onClick={() => window.confirm('Clear all pantry items? This cannot be undone.') && onClear()}
          >
            🗑 Clear All Items
          </button>
        </>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────
// RECIPES TAB
// ─────────────────────────────────────────────

function MacroBar({ macros }) {
  if (!macros) return null;
  return (
    <div className="macro-row">
      <div className="macro-item">
        <span className="macro-value">{macros.calories}</span>
        <span className="macro-label">kcal</span>
      </div>
      <div className="macro-item">
        <span className="macro-value">{macros.protein}g</span>
        <span className="macro-label">protein</span>
      </div>
      <div className="macro-item">
        <span className="macro-value">{macros.carbs}g</span>
        <span className="macro-label">carbs</span>
      </div>
      <div className="macro-item">
        <span className="macro-value">{macros.fat}g</span>
        <span className="macro-label">fat</span>
      </div>
      {macros.fiber != null && (
        <div className="macro-item">
          <span className="macro-value">{macros.fiber}g</span>
          <span className="macro-label">fiber</span>
        </div>
      )}
    </div>
  );
}

function RecipeCard({ recipe, expanded, onToggle }) {
  return (
    <div className={`recipe-card ${expanded ? 'expanded' : ''}`} onClick={onToggle}>
      <div className="recipe-card-header">
        <span className="recipe-emoji">{recipe.emoji}</span>
        <div>
          <div className="recipe-title">{recipe.title}</div>
          <div className="recipe-desc">{recipe.description}</div>
        </div>
      </div>

      <div className="recipe-badges">
        {recipe.trending && (
          <span className="badge badge-trending">
            🔥 Trending{recipe.trendSource ? ` on ${recipe.trendSource}` : ''}
          </span>
        )}
        {recipe.tags?.includes('vegetarian') && <span className="badge badge-veggie">🌱 Veggie</span>}
        {recipe.tags?.includes('meat')        && <span className="badge badge-meat">🥩 Meat</span>}
        {recipe.tags?.includes('toddler-friendly') && <span className="badge badge-toddler">👶 Toddler</span>}
        {recipe.tags?.includes('quick')       && <span className="badge badge-quick">⚡ Quick</span>}
        {recipe.tags?.includes('one-pot')     && <span className="badge badge-quick">🥘 One-pot</span>}
      </div>

      <MacroBar macros={recipe.macros} />

      {expanded && (
        <div className="recipe-detail" onClick={e => e.stopPropagation()}>
          <div className="recipe-meta">
            <span>⏱ {recipe.prepTime}</span>
            <span>👥 {recipe.servings} servings</span>
          </div>

          <div className="detail-section-title">Ingredients</div>
          <div style={{ marginBottom: 14 }}>
            {recipe.ingredientsNeeded?.map((ing, i) => (
              <div key={i} className={`ingredient-row ${ing.inPantry ? 'have' : 'need'}`}>
                <span>{ing.name} — {ing.amount}</span>
                {ing.inPantry
                  ? <span className="have-tag">✓ You have it</span>
                  : <span className="need-tag">🛒 Need to buy</span>}
              </div>
            ))}
          </div>

          <div className="detail-section-title">How to make it</div>
          <ol className="recipe-steps-list">
            {recipe.steps?.map((step, i) => <li key={i}>{step}</li>)}
          </ol>
        </div>
      )}

      <div className="recipe-toggle-hint">{expanded ? '▲ Show less' : '▼ See full recipe'}</div>
    </div>
  );
}

function RecipesTab({ pantry, recipes, onGenerate, loading }) {
  const [expandedId, setExpandedId] = useState(null);
  const [filter, setFilter] = useState('all');

  const hasTrending = recipes.some(r => r.trending);

  const filtered = recipes.filter(r => {
    if (filter === 'all')     return true;
    if (filter === 'veggie')  return r.tags?.includes('vegetarian');
    if (filter === 'meat')    return r.tags?.includes('meat');
    if (filter === 'toddler') return r.tags?.includes('toddler-friendly');
    if (filter === 'trending') return r.trending;
    return true;
  });

  return (
    <div className="tab-content">
      <div className="section-title">Recipe Ideas</div>
      <div className="section-subtitle">
        Based on your {pantry.length} pantry item{pantry.length !== 1 ? 's' : ''}
      </div>

      <button className="btn btn-orange mb-14" onClick={onGenerate} disabled={loading || pantry.length === 0}>
        {loading ? (
          <>
            <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2, margin: 0 }} />
            Searching recipes &amp; trends...
          </>
        ) : recipes.length > 0 ? '🔄 Refresh Recipes' : '✨ Find Recipes for Me'}
      </button>

      {pantry.length === 0 && !loading && (
        <div className="card" style={{ textAlign: 'center', padding: '20px 16px', color: 'var(--text-muted)', fontSize: 14 }}>
          📸 Scan your fridge first so we know what you have
        </div>
      )}

      {loading && (
        <div className="loading-state">
          <div className="spinner" />
          <p>Finding recipes you can make right now…<br />Checking what's trending this week…</p>
        </div>
      )}

      {!loading && recipes.length > 0 && (
        <>
          {hasTrending && (
            <div className="info-banner info-banner-trending">
              🔥 We matched your pantry to this week's trending recipes — look for the flame badge!
            </div>
          )}

          <div className="filter-tabs">
            {[
              { id: 'all',     label: '🍽 All' },
              { id: 'veggie',  label: '🌱 Veggie' },
              { id: 'meat',    label: '🥩 Meat' },
              { id: 'toddler', label: '👶 Toddler' },
              ...(hasTrending ? [{ id: 'trending', label: '🔥 Trending' }] : []),
            ].map(tab => (
              <button
                key={tab.id}
                className={`filter-tab ${filter === tab.id ? 'active' : ''}`}
                onClick={() => setFilter(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {filtered.length === 0
            ? <div className="card" style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)', fontSize: 14 }}>No recipes match this filter — try "All"</div>
            : filtered.map(r => (
                <RecipeCard
                  key={r.id}
                  recipe={r}
                  expanded={expandedId === r.id}
                  onToggle={() => setExpandedId(expandedId === r.id ? null : r.id)}
                />
              ))}
        </>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────
// SHOPPING TAB
// ─────────────────────────────────────────────

function ShoppingTab({ pantry, recipes, shoppingList, onGenerate, onToggle, loading }) {
  const categories = [...new Set(shoppingList.map(i => i.category))];
  const doneCount = shoppingList.filter(i => i.checked).length;

  function share() {
    const pending = shoppingList.filter(i => !i.checked);
    if (!pending.length) { alert('Everything is checked off! 🎉'); return; }
    const text = '🛒 Shopping List\n\n' + pending.map(i => `• ${i.icon} ${i.name} — ${i.quantity}${i.note ? ` (${i.note})` : ''}`).join('\n');
    if (navigator.share) navigator.share({ title: 'Shopping List', text });
    else navigator.clipboard.writeText(text).then(() => alert('Copied to clipboard!'));
  }

  return (
    <div className="tab-content">
      <div className="shopping-header">
        <div>
          <div className="section-title">Shopping List</div>
          <div className="section-subtitle">
            {shoppingList.length > 0
              ? `${doneCount} of ${shoppingList.length} items done`
              : 'Generate a smart weekly list'}
          </div>
        </div>
        {shoppingList.length > 0 && (
          <button className="btn btn-outline btn-sm" onClick={share}>📤 Share</button>
        )}
      </div>

      <button className="btn btn-primary mb-14" onClick={onGenerate} disabled={loading}>
        {loading ? (
          <>
            <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2, margin: 0 }} />
            Building your list…
          </>
        ) : shoppingList.length > 0 ? '🔄 Refresh List' : '🛒 Build Shopping List'}
      </button>

      {loading && (
        <div className="loading-state">
          <div className="spinner" />
          <p>Analysing your pantry and building a smart weekly list…</p>
        </div>
      )}

      {!loading && shoppingList.length === 0 && (
        <div className="empty-state">
          <span className="empty-icon">🛒</span>
          <h3>No list yet</h3>
          <p>Tap the button above to generate a smart shopping list based on what you have (and need)</p>
        </div>
      )}

      {!loading && shoppingList.length > 0 && (
        <>
          {doneCount === shoppingList.length && (
            <div className="info-banner info-banner-success mb-14" style={{ textAlign: 'center', fontWeight: 700 }}>
              🎉 All done — great shop!
            </div>
          )}

          {categories.map(cat => {
            const items = shoppingList.filter(i => i.category === cat);
            const meta = CATEGORY_META[cat] || CATEGORY_META.other;
            return (
              <div key={cat} className="category-section">
                <div className="category-header">{meta.icon} {meta.label}</div>
                {items.map(item => (
                  <div
                    key={item.id}
                    className={`shopping-item ${item.checked ? 'checked' : ''}`}
                    onClick={() => onToggle(item.id)}
                  >
                    <input
                      type="checkbox"
                      checked={item.checked}
                      onChange={() => onToggle(item.id)}
                      onClick={e => e.stopPropagation()}
                    />
                    <div style={{ flex: 1 }}>
                      <div className="item-name">{item.icon} {item.name}</div>
                      {item.note && <div className="item-note">{item.note}</div>}
                    </div>
                    <span className="item-qty">{item.quantity}</span>
                  </div>
                ))}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────
// RECEIPT SCANNER (within Scan tab)
// ─────────────────────────────────────────────

function ReceiptScanner({ onReceiptScanned }) {
  const [scanning, setScanning] = useState(false);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const inputRef = useRef(null);

  async function handlePhoto(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPreview(URL.createObjectURL(file));
    setResult(null);
    setError(null);
    setScanning(true);
    try {
      const b64 = await compressImage(file, 1600, 0.9); // higher quality for text
      const res = await fetch('/api/receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: b64 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not read receipt');
      setResult(data);
    } catch (err) {
      setError(err.message || 'Could not read the receipt. Try a clearer, well-lit photo.');
    } finally {
      setScanning(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  function confirm() {
    if (!result) return;
    const pantryItems = result.items.filter(i => i.addToPantry);
    onReceiptScanned(result, pantryItems);
    setResult(null);
    setPreview(null);
  }

  return (
    <div style={{ marginTop: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
        <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.6px' }}>or</span>
        <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
      </div>

      <div className="card" style={{ textAlign: 'center', padding: '16px' }}>
        <div style={{ fontSize: 28, marginBottom: 6 }}>🧾</div>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>Scan a Receipt</div>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 14, lineHeight: 1.5 }}>
          Photo your supermarket receipt to update your pantry and track what you spent
        </p>
        <div className="camera-button-wrapper" style={{ display: 'inline-block' }}>
          <button className="btn btn-secondary" style={{ width: 'auto', padding: '12px 24px', fontSize: 15 }}>
            📷 Scan Receipt
          </button>
          <input ref={inputRef} type="file" accept="image/*" capture="environment" onChange={handlePhoto} />
        </div>
      </div>

      {preview && (
        <div className="scan-preview" style={{ marginTop: 12 }}>
          <img src={preview} alt="Receipt" />
          {scanning && (
            <div className="scan-overlay">
              <div style={{ textAlign: 'center' }}>
                <div className="spinner" style={{ borderColor: 'rgba(255,255,255,0.25)', borderTopColor: 'white', margin: '0 auto 12px' }} />
                <div>Reading your receipt…</div>
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="card mt-12" style={{ background: '#FFF1F1', color: '#B91C1C', fontSize: 14 }}>⚠️ {error}</div>
      )}

      {result && (
        <div className="card mt-12">
          {/* Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, alignItems: 'flex-start' }}>
            <div>
              <div style={{ fontWeight: 800, fontSize: 17 }}>{result.storeName || 'Supermarket'}</div>
              {result.date && <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{new Date(result.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</div>}
            </div>
            {result.totalSpend != null && (
              <div style={{ background: 'var(--green-pale)', borderRadius: 12, padding: '8px 14px', textAlign: 'center' }}>
                <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--green-dark)' }}>
                  {result.currency === 'GBP' ? '£' : '$'}{result.totalSpend.toFixed(2)}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>TOTAL SPENT</div>
              </div>
            )}
          </div>

          {/* Items */}
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 8 }}>
            {result.items.filter(i => i.addToPantry).length} items to add to pantry
          </div>
          <div style={{ maxHeight: 220, overflowY: 'auto', marginBottom: 14 }}>
            {result.items.map(item => (
              <div key={item.id} style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '7px 0', borderBottom: '1px solid var(--border)', fontSize: 14,
                opacity: item.addToPantry ? 1 : 0.4,
              }}>
                <span>{item.icon} {item.name}</span>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  {item.price != null && <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>£{item.price.toFixed(2)}</span>}
                  {item.addToPantry && <span style={{ color: 'var(--green-light)', fontSize: 13, fontWeight: 600 }}>+ pantry</span>}
                </div>
              </div>
            ))}
          </div>

          <button className="btn btn-primary" onClick={confirm}>
            ✓ Save to Pantry & Log Spend
          </button>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────
// SPEND TRACKER (shown in Scan tab)
// ─────────────────────────────────────────────

function SpendTracker({ spendHistory }) {
  if (!spendHistory.length) return null;

  const currency = spendHistory[0]?.currency === 'USD' ? '$' : '£';

  // Current month
  const now = new Date();
  const thisMonth = spendHistory.filter(r => {
    if (!r.date) return false;
    const d = new Date(r.date);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  });
  const thisMonthTotal = thisMonth.reduce((s, r) => s + (r.totalSpend || 0), 0);

  // Last month
  const lastMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonth = spendHistory.filter(r => {
    if (!r.date) return false;
    const d = new Date(r.date);
    return d.getMonth() === lastMonthDate.getMonth() && d.getFullYear() === lastMonthDate.getFullYear();
  });
  const lastMonthTotal = lastMonth.reduce((s, r) => s + (r.totalSpend || 0), 0);

  // Recent trips
  const recent = spendHistory.slice(0, 5);

  return (
    <div style={{ marginTop: 20 }}>
      <div style={{ fontWeight: 800, fontSize: 18, marginBottom: 12 }}>💳 Spend Tracker</div>

      <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
        <div className="summary-card" style={{ flex: 1 }}>
          <span className="summary-number">{currency}{thisMonthTotal.toFixed(0)}</span>
          <span className="summary-label">This month</span>
        </div>
        {lastMonthTotal > 0 && (
          <div className="summary-card" style={{ flex: 1 }}>
            <span className="summary-number">{currency}{lastMonthTotal.toFixed(0)}</span>
            <span className="summary-label">Last month</span>
          </div>
        )}
        <div className="summary-card" style={{ flex: 1 }}>
          <span className="summary-number">{spendHistory.filter(r => r.totalSpend).length}</span>
          <span className="summary-label">Trips logged</span>
        </div>
      </div>

      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 8 }}>
        Recent shops
      </div>
      {recent.map((r, i) => (
        <div key={i} style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '10px 14px', background: 'white', borderRadius: 12, marginBottom: 7,
          boxShadow: '0 1px 4px rgba(0,0,0,0.05)',
        }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 14 }}>{r.storeName || 'Shop'}</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {r.date ? new Date(r.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : 'Unknown date'}
              {' · '}{r.items?.filter(i => i.addToPantry).length || 0} items
            </div>
          </div>
          {r.totalSpend != null && (
            <div style={{ fontWeight: 800, fontSize: 17, color: 'var(--green-dark)' }}>
              {currency}{r.totalSpend.toFixed(2)}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ─────────────────────────────────────────────
// MAIN APP
// ─────────────────────────────────────────────

export default function App() {
  const [tab, setTab] = useState('scan');
  const [householdCode, setHouseholdCode] = useState(null);
  const [showSetup, setShowSetup] = useState(false);
  const [pantry, setPantry] = useState([]);
  const [essentials, setEssentials] = useState(DEFAULT_ESSENTIALS);
  const [recipes, setRecipes] = useState([]);
  const [shoppingList, setShoppingList] = useState([]);
  const [spendHistory, setSpendHistory] = useState([]); // array of receipt scans
  const [loadingRecipes, setLoadingRecipes] = useState(false);
  const [loadingShopping, setLoadingShopping] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = useCallback(msg => setToast(msg), []);

  // ── Bootstrap ──────────────────────────────
  useEffect(() => {
    const saved = localStorage.getItem('pp_code');
    if (saved) {
      setHouseholdCode(saved);
    } else {
      setShowSetup(true);
    }
  }, []);

  // ── Load from server when code known ───────
  useEffect(() => {
    if (!householdCode) return;
    loadData(householdCode);
  }, [householdCode]);

  async function loadData(code) {
    const local = localStorage.getItem(`pp_data_${code}`);
    if (local) {
      try {
        const d = JSON.parse(local);
        setPantry(d.ingredients || []);
        setShoppingList(d.shoppingList || []);
        if (d.essentials?.length) setEssentials(d.essentials);
        if (d.spendHistory?.length) setSpendHistory(d.spendHistory);
      } catch {}
    }
    try {
      const res = await fetch(`/api/pantry?code=${code}`);
      if (res.ok) {
        const d = await res.json();
        if (d.ingredients || d.shoppingList) {
          setPantry(d.ingredients || []);
          setShoppingList(d.shoppingList || []);
          if (d.essentials?.length) setEssentials(d.essentials);
          if (d.spendHistory?.length) setSpendHistory(d.spendHistory);
          cache(code, d.ingredients || [], d.shoppingList || [], d.essentials || DEFAULT_ESSENTIALS, d.spendHistory || []);
        }
      }
    } catch {}
  }

  function cache(code, ingredients, sl, ess = essentials, sh = spendHistory) {
    localStorage.setItem(`pp_data_${code}`, JSON.stringify({ ingredients, shoppingList: sl, essentials: ess, spendHistory: sh }));
  }

  async function persist(newPantry, newSL, newEssentials = essentials, newSpendHistory = spendHistory) {
    if (!householdCode) return;
    cache(householdCode, newPantry, newSL, newEssentials, newSpendHistory);
    try {
      await fetch(`/api/pantry?code=${householdCode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ingredients: newPantry, shoppingList: newSL, essentials: newEssentials, spendHistory: newSpendHistory, lastUpdated: new Date().toISOString() }),
      });
    } catch {}
  }

  // ── Handlers ───────────────────────────────

  function setupSave(code) {
    localStorage.setItem('pp_code', code);
    setHouseholdCode(code);
    setShowSetup(false);
  }

  function handleScanComplete(newItems) {
    const existingNames = new Set(pantry.map(i => i.name.toLowerCase()));
    const fresh = newItems.filter(i => !existingNames.has(i.name.toLowerCase()));
    const updated = [...fresh, ...pantry];
    setPantry(updated);
    persist(updated, shoppingList);
    showToast(`✓ Added ${fresh.length} new item${fresh.length !== 1 ? 's' : ''} to your pantry`);
    setTab('pantry');
  }

  function handleRemoveItem(id) {
    const updated = pantry.filter(i => i.id !== id);
    setPantry(updated);
    persist(updated, shoppingList);
  }

  function handleClearPantry() {
    setPantry([]);
    persist([], shoppingList);
    showToast('Pantry cleared');
  }

  // ── Receipt handler ────────────────────────
  function handleReceiptScanned(receipt, pantryItems) {
    // Add purchased items to pantry
    if (pantryItems.length) {
      const existingNames = new Set(pantry.map(i => i.name.toLowerCase()));
      const fresh = pantryItems.filter(i => !existingNames.has(i.name.toLowerCase()));
      const updatedPantry = [...fresh, ...pantry];
      setPantry(updatedPantry);

      // Save receipt to spend history
      const updatedHistory = [receipt, ...spendHistory].slice(0, 50); // keep last 50
      setSpendHistory(updatedHistory);
      persist(updatedPantry, shoppingList, essentials, updatedHistory);
      showToast(`✓ Added ${fresh.length} item${fresh.length !== 1 ? 's' : ''} · £${receipt.totalSpend?.toFixed(2) || '?'} logged`);
    } else {
      const updatedHistory = [receipt, ...spendHistory].slice(0, 50);
      setSpendHistory(updatedHistory);
      persist(pantry, shoppingList, essentials, updatedHistory);
      showToast(`Receipt logged — £${receipt.totalSpend?.toFixed(2) || '?'} at ${receipt.storeName || 'store'}`);
    }
  }

  // ── Essentials handlers ────────────────────
  function handleAddEssential(item) {
    const updated = [...essentials, item];
    setEssentials(updated);
    persist(pantry, shoppingList, updated);
  }

  function handleRemoveEssential(id) {
    const updated = essentials.filter(e => e.id !== id);
    setEssentials(updated);
    persist(pantry, shoppingList, updated);
  }

  function handleResetEssentials() {
    setEssentials(DEFAULT_ESSENTIALS);
    persist(pantry, shoppingList, DEFAULT_ESSENTIALS);
    showToast('Essentials reset to defaults');
  }

  async function handleGenerateRecipes() {
    if (!pantry.length) return;
    setLoadingRecipes(true);
    try {
      const res = await fetch('/api/recipes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ingredients: pantry }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setRecipes(data.recipes);
      if (data.hasTrending) showToast('🔥 Found trending recipes that match your pantry!');
      else showToast(`✓ Found ${data.recipes.length} recipes for you`);
    } catch (err) {
      showToast('Could not load recipes — please try again');
    } finally {
      setLoadingRecipes(false);
    }
  }

  async function handleGenerateShopping() {
    setLoadingShopping(true);
    // Work out which essentials are missing so the API can prioritise them
    const missingEssentials = essentials.filter(e => !isEssentialInPantry(e, pantry));
    try {
      const res = await fetch('/api/shopping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ingredients: pantry, recipes, missingEssentials }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      const newSL = data.items;
      setShoppingList(newSL);
      persist(pantry, newSL);
      showToast(`✓ ${newSL.length}-item shopping list ready`);
    } catch {
      showToast('Could not build shopping list — please try again');
    } finally {
      setLoadingShopping(false);
    }
  }

  function handleToggleShopping(id) {
    const updated = shoppingList.map(i => i.id === id ? { ...i, checked: !i.checked } : i);
    setShoppingList(updated);
    persist(pantry, updated);
  }

  const missingEssentialsCount = essentials.filter(e => !isEssentialInPantry(e, pantry)).length;

  const TABS = [
    { id: 'scan',     icon: '📸', label: 'Scan' },
    { id: 'pantry',   icon: '🥦', label: 'Pantry',   badge: missingEssentialsCount || null },
    { id: 'recipes',  icon: '🍽', label: 'Recipes' },
    { id: 'shopping', icon: '🛒', label: 'Shopping',  badge: shoppingList.filter(i => !i.checked).length || null },
  ];

  return (
    <>
      <Head>
        <title>Pantry Pal</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Pantry Pal" />
        <meta name="theme-color" content="#2D6A4F" />
        <link rel="manifest" href="/manifest.json" />
      </Head>

      {showSetup && <SetupModal onSave={setupSave} />}
      {toast && <Toast message={toast} onDone={() => setToast(null)} />}

      {/* Header */}
      <header className="app-header">
        <h1>🥦 Pantry Pal</h1>
        {householdCode && (
          <button
            className="household-badge"
            onClick={() => {
              if (window.confirm(`Household: ${householdCode}\n\nSwitch household? (You'll need to re-enter the code)`)) {
                localStorage.removeItem('pp_code');
                setHouseholdCode(null);
                setPantry([]); setRecipes([]); setShoppingList([]);
                setShowSetup(true);
              }
            }}
          >
            {householdCode}
          </button>
        )}
      </header>

      {/* Content */}
      <main className="app-content">
        {tab === 'scan'     && <ScanTab pantry={pantry} onScanComplete={handleScanComplete} onReceiptScanned={handleReceiptScanned} spendHistory={spendHistory} showToast={showToast} />}
        {tab === 'pantry'   && <PantryTab pantry={pantry} essentials={essentials} onRemove={handleRemoveItem} onClear={handleClearPantry} onAddEssential={handleAddEssential} onRemoveEssential={handleRemoveEssential} onResetEssentials={handleResetEssentials} />}
        {tab === 'recipes'  && <RecipesTab pantry={pantry} recipes={recipes} onGenerate={handleGenerateRecipes} loading={loadingRecipes} />}
        {tab === 'shopping' && <ShoppingTab pantry={pantry} recipes={recipes} shoppingList={shoppingList} onGenerate={handleGenerateShopping} onToggle={handleToggleShopping} loading={loadingShopping} />}
      </main>

      {/* Bottom nav */}
      <nav className="bottom-nav">
        {TABS.map(t => (
          <button key={t.id} className={`nav-tab ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)}>
            <div className="tab-icon-wrap">
              <span className="tab-icon">{t.icon}</span>
              {t.badge > 0 && <span className="tab-badge">{t.badge > 9 ? '9+' : t.badge}</span>}
            </div>
            {t.label}
          </button>
        ))}
      </nav>
    </>
  );
}
