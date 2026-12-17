import React, { useMemo, useRef, useState } from 'react';
import { Check, Layers, Plus, Save, Sparkles, Trash2, Upload, UserPlus } from 'lucide-react';
import { useDevusEcosystem } from '../context/DevusEcosystemContext';
import { devusApi } from '../services/devusApi';
import type { CosmeticCategory, CosmeticItem, CosmeticRarity } from '../shared/types';
import { MinecraftCharacter3D, type CharacterPose } from './MinecraftCharacter3D';

const RARITIES: CosmeticRarity[] = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Mythic', 'Exclusive'];

const SUBTYPES: Record<CosmeticCategory, string[]> = {
  capes: ['Classic', 'Animated', 'Gradient', 'Limited'],
  hats: ['Crown', 'Ears', 'Mask', 'Decorative Helmet'],
  auras: ['Violet Aura', 'Neon Aura', 'Fire Aura', 'Star Aura'],
  wings: ['Classic Wings', 'Animated Wings', 'Neon Wings'],
  particles: ['Walk Trail', 'Jump Burst', 'Landing Ring', 'Ambient Orbit'],
};

export const DevusCosmeticsStudioView: React.FC = () => {
  const {
    lang,
    t,
    activeAccount,
    accountsPublic,
    cosmetics,
    collections,
    saveCosmeticItem,
    deleteCosmeticItem,
    createCollection,
    refreshAll,
  } = useDevusEcosystem();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('Amethyst Phantom Cape');
  const [descriptionPl, setDescriptionPl] = useState('Autorski kosmetyk stworzony w Devus Cosmetics Studio.');
  const [descriptionEn, setDescriptionEn] = useState('Custom cosmetic crafted in Devus Cosmetics Studio.');
  const [category, setCategory] = useState<CosmeticCategory>('capes');
  const [subType, setSubType] = useState('Animated');
  const [rarity, setRarity] = useState<CosmeticRarity>('Legendary');
  const [collectionId, setCollectionId] = useState<string>(collections[0]?.id || '');
  const [primaryColor, setPrimaryColor] = useState('#140a24');
  const [secondaryColor, setSecondaryColor] = useState('#8b5cf6');
  const [accentColor, setAccentColor] = useState('#e879f9');
  const [animated, setAnimated] = useState(true);
  const [animationStyle, setAnimationStyle] = useState<CosmeticItem['animationStyle']>('wave');
  const [limited, setLimited] = useState(false);
  const [published, setPublished] = useState(true);
  const [textureDataUrl, setTextureDataUrl] = useState<string | undefined>(undefined);

  // 3D preview controls
  const [pose, setPose] = useState<CharacterPose>('showcase');
  const [cameraPreset, setCameraPreset] = useState<'front' | 'back' | 'quarter'>('back');

  // Assign to MS Account & Collection modal
  const [assignAccountId, setAssignAccountId] = useState(accountsPublic[0]?.id || '');
  const [newColName, setNewColName] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const canEdit =
    activeAccount && ['Owner', 'Administrator', 'Developer', 'Cosmetics Manager'].includes(activeAccount.role);

  const loadForEdit = (item: CosmeticItem) => {
    setEditingId(item.id);
    setName(item.name);
    setDescriptionPl(item.descriptionPl);
    setDescriptionEn(item.descriptionEn);
    setCategory(item.category);
    setSubType(item.subType);
    setRarity(item.rarity);
    setCollectionId(item.collectionId || '');
    setPrimaryColor(item.primaryColor);
    setSecondaryColor(item.secondaryColor);
    setAccentColor(item.accentColor);
    setAnimated(item.animated);
    setAnimationStyle(item.animationStyle);
    setLimited(item.limited);
    setPublished(item.published);
    setTextureDataUrl(item.textureDataUrl);
    if (item.category === 'capes' || item.category === 'wings') setCameraPreset('back');
    else setCameraPreset('quarter');
  };

  const resetNewDraft = () => {
    setEditingId(null);
    setName('New Devus Cosmetic');
    setTextureDataUrl(undefined);
  };

  const draftCosmetic: CosmeticItem = useMemo(
    () => ({
      id: editingId || 'preview-draft',
      name,
      descriptionPl,
      descriptionEn,
      category,
      subType,
      rarity,
      collectionId: collectionId || undefined,
      primaryColor,
      secondaryColor,
      accentColor,
      animated,
      animationStyle,
      textureDataUrl,
      published,
      limited,
      createdBy: activeAccount?.minecraftNick || 'Studio',
      createdAt: new Date().toISOString(),
    }),
    [
      editingId,
      name,
      descriptionPl,
      descriptionEn,
      category,
      subType,
      rarity,
      collectionId,
      primaryColor,
      secondaryColor,
      accentColor,
      animated,
      animationStyle,
      textureDataUrl,
      published,
      limited,
      activeAccount?.minecraftNick,
    ]
  );

  // Merge user's equipped cosmetics with live Studio draft preview on the matching slot
  const previewEquipped = useMemo(() => {
    const eq = activeAccount?.equippedCosmetics || {};
    const find = (id?: string) => cosmetics.find((c) => c.id === id) || null;
    return {
      capes: category === 'capes' ? draftCosmetic : find(eq.capes),
      hats: category === 'hats' ? draftCosmetic : find(eq.hats),
      wings: category === 'wings' ? draftCosmetic : find(eq.wings),
      auras: category === 'auras' ? draftCosmetic : find(eq.auras),
      particles: category === 'particles' ? draftCosmetic : find(eq.particles),
    };
  }, [activeAccount?.equippedCosmetics, cosmetics, category, draftCosmetic]);

  const handleSave = async (publishNow: boolean) => {
    if (!canEdit) {
      setStatusMsg(
        lang === 'pl'
          ? 'Brak uprawnień Cosmetics Manager / Admin do zapisu.'
          : 'Requires Cosmetics Manager or Admin role.'
      );
      return;
    }
    try {
      const saved = await saveCosmeticItem({
        ...draftCosmetic,
        id: editingId || undefined,
        published: publishNow,
      });
      setEditingId(saved.id);
      setPublished(saved.published);
      setStatusMsg(
        publishNow
          ? `${saved.name} opublikowano w ekosystemie Devus.`
          : `${saved.name} zapisano jako szkic.`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Save failed');
    }
  };

  const handleAssignToAccount = async () => {
    if (!editingId) {
      setStatusMsg(lang === 'pl' ? 'Najpierw zapisz kosmetyk przed przypisaniem.' : 'Save cosmetic before assigning.');
      return;
    }
    try {
      await devusApi.adminGrantOrRevokeCosmetic(assignAccountId, editingId, 'grant');
      await refreshAll();
      const target = accountsPublic.find((a) => a.id === assignAccountId);
      setStatusMsg(
        lang === 'pl'
          ? `Przypisano ${name} na stałe do konta Microsoft ${target?.minecraftNick || ''}.`
          : `Permanently bound ${name} to Microsoft account ${target?.minecraftNick || ''}.`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Grant failed');
    }
  };

  const handleTextureUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setTextureDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#07070b] text-zinc-100 p-6 lg:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img
              src="/assets/aistudio/Neonowy_fioletowy_emblemat_3D_D__1__db71ef5e.png"
              alt="Devus Cosmetics Studio"
              className="w-11 h-11 object-contain drop-shadow-[0_0_16px_rgba(168,85,247,0.55)] shrink-0"
            />
            <div>
              <h1 className="text-2xl font-bold">Devus Cosmetics Studio</h1>
              <p className="text-sm text-zinc-400">
                {lang === 'pl'
                  ? 'Tworzenie peleryn, czapek, skrzydeł, aur i cząsteczek z podglądem 3D na żywo oraz przypisaniem do kont Microsoft.'
                  : 'Author capes, hats, wings, auras, and particles with live 3D character preview and Microsoft account binding.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={resetNewDraft}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              <span>{t('studioCreateCosmetic')}</span>
            </button>
            <button
              onClick={() => handleSave(false)}
              disabled={!canEdit}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 hover:border-violet-500 disabled:opacity-40 text-xs font-semibold"
            >
              <Save className="w-4 h-4" />
              <span>{t('studioSaveDraft')}</span>
            </button>
            <button
              onClick={() => handleSave(true)}
              disabled={!canEdit}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs font-semibold"
            >
              <Check className="w-4 h-4" />
              <span>{t('studioPublish')}</span>
            </button>
          </div>
        </div>

        {statusMsg && (
          <div className="rounded-lg border border-violet-500/40 bg-violet-950/35 px-4 py-2.5 text-sm text-violet-100">
            {statusMsg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Existing Cosmetics & Collections Browser */}
          <div className="lg:col-span-3 space-y-4">
            <div className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-4 space-y-3">
              <h2 className="text-sm font-semibold flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-violet-400" />
                <span>{lang === 'pl' ? 'Katalog Studia' : 'Studio Catalog'} ({cosmetics.length})</span>
              </h2>
              <div className="max-h-80 overflow-y-auto space-y-1.5 pr-1">
                {cosmetics.map((c) => (
                  <div
                    key={c.id}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs cursor-pointer ${
                      editingId === c.id
                        ? 'border-violet-500 bg-violet-950/30'
                        : 'border-zinc-800/80 bg-zinc-900/50 hover:border-zinc-700'
                    }`}
                    onClick={() => loadForEdit(c)}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{c.name}</p>
                      <p className="text-[11px] font-mono text-zinc-400">
                        {c.category} · {c.rarity} {c.published ? '' : '· Draft'}
                      </p>
                    </div>
                    {canEdit && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteCosmeticItem(c.id);
                          if (editingId === c.id) resetNewDraft();
                        }}
                        aria-label={`Delete ${c.name}`}
                        className="text-zinc-500 hover:text-rose-400 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Collections Quick Create */}
            <div className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-4 space-y-3">
              <h2 className="text-sm font-semibold flex items-center gap-2">
                <Layers className="w-4 h-4 text-violet-400" />
                <span>{lang === 'pl' ? 'Kolekcje' : 'Collections'}</span>
              </h2>
              <div className="space-y-1.5 text-xs">
                {collections.map((col) => (
                  <div key={col.id} className="rounded-lg border border-zinc-800 px-3 py-2">
                    <p className="font-semibold">{col.name}</p>
                    <p className="text-zinc-500 font-mono">
                      {col.limited ? 'Limited' : 'Standard'} · {col.releaseDate}
                    </p>
                  </div>
                ))}
              </div>
              {canEdit && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newColName.trim()) return;
                    await createCollection({
                      name: newColName.trim(),
                      limited: true,
                      published: true,
                      cosmeticIds: editingId ? [editingId] : [],
                    });
                    setNewColName('');
                    setStatusMsg('Utworzono nową kolekcję.');
                  }}
                  className="flex gap-2"
                >
                  <input
                    value={newColName}
                    onChange={(e) => setNewColName(e.target.value)}
                    placeholder={lang === 'pl' ? 'Nowa kolekcja...' : 'New collection...'}
                    className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-violet-600 text-xs font-semibold"
                  >
                    +
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Center: 3D Minecraft Character Test Stage */}
          <div className="lg:col-span-5 space-y-3">
            <MinecraftCharacter3D
              skinPreset={activeAccount?.skinPreset || 'obsidian'}
              skinAccentHex={activeAccount?.skinAccentHex}
              equipped={previewEquipped}
              pose={pose}
              cameraPreset={cameraPreset}
              height={480}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-zinc-900 border border-zinc-800">
                {(['showcase', 'idle', 'walk', 'jump'] as CharacterPose[]).map((p) => (
                  <button
                    key={p}
                    onClick={() => setPose(p)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize ${
                      pose === p ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-zinc-900 border border-zinc-800">
                {(['front', 'quarter', 'back'] as const).map((cam) => (
                  <button
                    key={cam}
                    onClick={() => setCameraPreset(cam)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize ${
                      cameraPreset === cam ? 'bg-zinc-700 text-white' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {cam}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Properties, Textures, Animations & Account Grant */}
          <div className="lg:col-span-4 space-y-4">
            <div className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-5 space-y-4">
              <h2 className="text-sm font-semibold">
                {editingId ? (lang === 'pl' ? 'Edytuj kosmetyk' : 'Edit Cosmetic') : t('studioCreateCosmetic')}
              </h2>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-zinc-400 mb-1">Nazwa / Name</label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-zinc-400 mb-1">Category</label>
                    <select
                      value={category}
                      onChange={(e) => {
                        const nextCat = e.target.value as CosmeticCategory;
                        setCategory(nextCat);
                        setSubType(SUBTYPES[nextCat][0]);
                        setCameraPreset(nextCat === 'capes' || nextCat === 'wings' ? 'back' : 'quarter');
                      }}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                    >
                      <option value="capes">Capes (Peleryny)</option>
                      <option value="hats">Hats (Czapki / Korony)</option>
                      <option value="wings">Wings (Skrzydła)</option>
                      <option value="auras">Auras (Aury)</option>
                      <option value="particles">Particles (Cząsteczki)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-zinc-400 mb-1">Sub-Type</label>
                    <select
                      value={subType}
                      onChange={(e) => setSubType(e.target.value)}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                    >
                      {SUBTYPES[category].map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-zinc-400 mb-1">Rarity</label>
                    <select
                      value={rarity}
                      onChange={(e) => setRarity(e.target.value as CosmeticRarity)}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                    >
                      {RARITIES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-zinc-400 mb-1">Collection</label>
                    <select
                      value={collectionId}
                      onChange={(e) => setCollectionId(e.target.value)}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                    >
                      <option value="">None</option>
                      {collections.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Colors */}
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-zinc-400 mb-1">Primary</label>
                    <input
                      type="color"
                      value={primaryColor}
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      className="w-full h-9 rounded border border-zinc-700 bg-zinc-900 cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="block text-zinc-400 mb-1">Secondary</label>
                    <input
                      type="color"
                      value={secondaryColor}
                      onChange={(e) => setSecondaryColor(e.target.value)}
                      className="w-full h-9 rounded border border-zinc-700 bg-zinc-900 cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="block text-zinc-400 mb-1">Accent</label>
                    <input
                      type="color"
                      value={accentColor}
                      onChange={(e) => setAccentColor(e.target.value)}
                      className="w-full h-9 rounded border border-zinc-700 bg-zinc-900 cursor-pointer"
                    />
                  </div>
                </div>

                {/* Animation & Texture Import */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-zinc-400 mb-1">Animation</label>
                    <select
                      value={animationStyle}
                      onChange={(e) => {
                        const v = e.target.value as CosmeticItem['animationStyle'];
                        setAnimationStyle(v);
                        setAnimated(v !== 'none');
                      }}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                    >
                      <option value="wave">Wave Ripple</option>
                      <option value="flap">Wing Flap</option>
                      <option value="orbit">Energy Orbit</option>
                      <option value="pulse">Neon Pulse</option>
                      <option value="sparkle">Sparkle Trail</option>
                      <option value="none">Static</option>
                    </select>
                  </div>
                  <div className="flex flex-col justify-end">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg"
                      onChange={handleTextureUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 hover:border-violet-500 px-3 py-2 text-xs font-medium"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Import Texture</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-zinc-400 mb-1">Opis (PL)</label>
                  <textarea
                    rows={2}
                    value={descriptionPl}
                    onChange={(e) => setDescriptionPl(e.target.value)}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-white"
                  />
                </div>

                <label className="flex items-center justify-between pt-1">
                  <span className="text-zinc-300">Limited Edition Drop</span>
                  <input
                    type="checkbox"
                    checked={limited}
                    onChange={(e) => setLimited(e.target.checked)}
                    className="accent-violet-600"
                  />
                </label>
              </div>
            </div>

            {/* Assign directly to Microsoft Account UUID */}
            <div className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-4 space-y-3">
              <h3 className="text-xs font-semibold flex items-center gap-2 text-zinc-200">
                <UserPlus className="w-4 h-4 text-violet-400" />
                <span>{t('studioAssignToMs')}</span>
              </h3>
              <div className="flex gap-2">
                <select
                  value={assignAccountId}
                  onChange={(e) => setAssignAccountId(e.target.value)}
                  className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                >
                  {accountsPublic.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.minecraftNick} ({a.minecraftUuid.slice(0, 8)}...)
                    </option>
                  ))}
                </select>
                <button
                  onClick={handleAssignToAccount}
                  disabled={!canEdit || !editingId}
                  className="px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap"
                >
                  Grant
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
