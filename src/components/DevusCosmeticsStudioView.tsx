import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Layers,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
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
    deleteCollection,
    refreshAll,
  } = useDevusEcosystem();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('Amethyst Phantom Cape');
  const [descriptionPl, setDescriptionPl] = useState('Autorski kosmetyk stworzony w Devus Cosmetics Studio.');
  const [descriptionEn, setDescriptionEn] = useState('Custom cosmetic crafted in Devus Cosmetics Studio.');
  const [category, setCategory] = useState<CosmeticCategory>('capes');
  const [subType, setSubType] = useState('Animated');
  const [rarity, setRarity] = useState<CosmeticRarity>('Legendary');
  const [collectionId, setCollectionId] = useState<string>('');
  const [primaryColor, setPrimaryColor] = useState('#140a24');
  const [secondaryColor, setSecondaryColor] = useState('#8b5cf6');
  const [accentColor, setAccentColor] = useState('#e879f9');
  const [animated, setAnimated] = useState(true);
  const [animationStyle, setAnimationStyle] = useState<CosmeticItem['animationStyle']>('wave');
  const [limited, setLimited] = useState(false);
  const [published, setPublished] = useState(true);
  const [textureDataUrl, setTextureDataUrl] = useState<string | undefined>(undefined);
  const [cfgScale, setCfgScale] = useState<number>(1);
  const [cfgGlow, setCfgGlow] = useState<number>(1.2);
  const [cfgSpeed, setCfgSpeed] = useState<number>(1);

  // Catalog search & filters
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogCategory, setCatalogCategory] = useState<'all' | CosmeticCategory>('all');
  const [catalogStatus, setCatalogStatus] = useState<'all' | 'published' | 'draft'>('all');

  // 3D preview controls
  const [pose, setPose] = useState<CharacterPose>('showcase');
  const [cameraPreset, setCameraPreset] = useState<'front' | 'back' | 'quarter'>('back');

  // Assign to MS Account & Collection modal
  const [assignAccountId, setAssignAccountId] = useState(accountsPublic[0]?.id || '');
  const [newColName, setNewColName] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [statusTone, setStatusTone] = useState<'ok' | 'err'>('ok');
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!assignAccountId && accountsPublic.length > 0) {
      setAssignAccountId(accountsPublic[0].id);
    }
  }, [accountsPublic, assignAccountId]);

  const canEdit = Boolean(
    activeAccount && ['Owner', 'Administrator', 'Developer', 'Cosmetics Manager'].includes(activeAccount.role)
  );

  const showStatus = (msg: string, tone: 'ok' | 'err' = 'ok') => {
    setStatusMsg(msg);
    setStatusTone(tone);
  };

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
    setCfgScale(item.customConfig?.scale ?? 1);
    setCfgGlow(item.customConfig?.glowIntensity ?? 1.2);
    setCfgSpeed(item.customConfig?.speed ?? 1);
    if (item.category === 'capes' || item.category === 'wings') setCameraPreset('back');
    else setCameraPreset('quarter');
  };

  const resetNewDraft = () => {
    setEditingId(null);
    setName(lang === 'pl' ? 'Nowy Kosmetyk Devus' : 'New Devus Cosmetic');
    setDescriptionPl('Autorski kosmetyk stworzony w Devus Cosmetics Studio.');
    setDescriptionEn('Custom cosmetic crafted in Devus Cosmetics Studio.');
    setCategory('capes');
    setSubType('Animated');
    setRarity('Epic');
    setCollectionId(collections[0]?.id || '');
    setPrimaryColor('#140a24');
    setSecondaryColor('#8b5cf6');
    setAccentColor('#e879f9');
    setAnimated(true);
    setAnimationStyle('wave');
    setLimited(false);
    setPublished(true);
    setTextureDataUrl(undefined);
    setCfgScale(1);
    setCfgGlow(1.2);
    setCfgSpeed(1);
    setCameraPreset('back');
  };

  const duplicateToNewDraft = (item: CosmeticItem) => {
    loadForEdit(item);
    setEditingId(null);
    setName(`${item.name} Copy`);
    setPublished(false);
    showStatus(
      lang === 'pl'
        ? `Skopiowano „${item.name}” jako nowy szkic — zapisz lub opublikuj.`
        : `Duplicated "${item.name}" as a new draft — save or publish when ready.`
    );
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
      customConfig: {
        scale: cfgScale,
        glowIntensity: cfgGlow,
        speed: cfgSpeed,
      },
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
      cfgScale,
      cfgGlow,
      cfgSpeed,
      published,
      limited,
      activeAccount?.minecraftNick,
    ]
  );

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return cosmetics.filter((c) => {
      if (catalogCategory !== 'all' && c.category !== catalogCategory) return false;
      if (catalogStatus === 'published' && !c.published) return false;
      if (catalogStatus === 'draft' && c.published) return false;
      if (q && !c.name.toLowerCase().includes(q) && !c.rarity.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [cosmetics, catalogSearch, catalogCategory, catalogStatus]);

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

  const handleSave = async (publishNow: boolean): Promise<CosmeticItem | null> => {
    if (!canEdit) {
      showStatus(
        lang === 'pl' ? 'Brak uprawnień Cosmetics Manager / Admin do zapisu.' : 'Requires Cosmetics Manager or Admin role.',
        'err'
      );
      return null;
    }
    if (!name.trim()) {
      showStatus(lang === 'pl' ? 'Podaj nazwę kosmetyku przed zapisaniem.' : 'Cosmetic name is required.', 'err');
      return null;
    }
    try {
      setBusy(true);
      const saved = await saveCosmeticItem({
        ...draftCosmetic,
        id: editingId || undefined,
        published: publishNow,
      });
      setEditingId(saved.id);
      setPublished(saved.published);
      showStatus(
        publishNow
          ? lang === 'pl'
            ? `Zapisano i opublikowano „${saved.name}” w ekosystemie Devus.`
            : `Saved and published "${saved.name}" in Devus ecosystem.`
          : lang === 'pl'
          ? `Zapisano „${saved.name}” jako szkic (ukryty dla graczy).`
          : `Saved "${saved.name}" as draft.`
      );
      return saved;
    } catch (err) {
      showStatus(err instanceof Error ? err.message : 'Save failed', 'err');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCosmetic = async (id: string, itemName: string) => {
    if (!canEdit) return;
    try {
      setBusy(true);
      await deleteCosmeticItem(id);
      if (editingId === id) {
        resetNewDraft();
      }
      showStatus(
        lang === 'pl'
          ? `Usunięto kosmetyk „${itemName}” z katalogu oraz kont graczy.`
          : `Deleted cosmetic "${itemName}" from catalog and user bindings.`
      );
    } catch (err) {
      showStatus(err instanceof Error ? err.message : 'Delete failed', 'err');
    } finally {
      setBusy(false);
    }
  };

  const handleGrantOrRevokeAccount = async (action: 'grant' | 'revoke') => {
    if (!canEdit || !assignAccountId) return;
    try {
      setBusy(true);
      let targetCosmeticId = editingId;
      let targetCosmeticName = name;
      if (!targetCosmeticId) {
        if (action === 'revoke') {
          showStatus(
            lang === 'pl' ? 'Wybierz zapisany kosmetyk z katalogu do odebrania.' : 'Select a saved cosmetic to revoke.',
            'err'
          );
          return;
        }
        const saved = await saveCosmeticItem({
          ...draftCosmetic,
          id: undefined,
          published: true,
        });
        targetCosmeticId = saved.id;
        targetCosmeticName = saved.name;
        setEditingId(saved.id);
        setPublished(saved.published);
      }

      await devusApi.adminGrantOrRevokeCosmetic(assignAccountId, targetCosmeticId, action);
      await refreshAll();
      const target = accountsPublic.find((a) => a.id === assignAccountId);
      showStatus(
        action === 'grant'
          ? lang === 'pl'
            ? `Przypisano „${targetCosmeticName}” na stałe do konta Microsoft ${target?.minecraftNick || ''}.`
            : `Permanently bound "${targetCosmeticName}" to Microsoft account ${target?.minecraftNick || ''}.`
          : lang === 'pl'
          ? `Odebrano „${targetCosmeticName}” z konta Microsoft ${target?.minecraftNick || ''}.`
          : `Revoked "${targetCosmeticName}" from Microsoft account ${target?.minecraftNick || ''}.`
      );
    } catch (err) {
      showStatus(err instanceof Error ? err.message : 'Account update failed', 'err');
    } finally {
      setBusy(false);
    }
  };

  const handleTextureUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setTextureDataUrl(reader.result);
        showStatus(lang === 'pl' ? `Załadowano teksturę: ${file.name}` : `Loaded texture: ${file.name}`);
      }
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
                  ? 'Tworzenie, edycja, publikacja i usuwanie peleryn, czapek, skrzydeł, aur oraz cząsteczek z podglądem 3D na żywo.'
                  : 'Create, edit, publish, and delete capes, hats, wings, auras, and particles with live 3D preview.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={resetNewDraft}
              disabled={busy}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              <span>{t('studioCreateCosmetic')}</span>
            </button>
            <button
              onClick={() => handleSave(false)}
              disabled={!canEdit || busy}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 hover:border-violet-500 disabled:opacity-40 text-xs font-semibold"
            >
              <Save className="w-4 h-4" />
              <span>{t('studioSaveDraft')}</span>
            </button>
            <button
              onClick={() => handleSave(true)}
              disabled={!canEdit || busy}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs font-semibold"
            >
              <Check className="w-4 h-4" />
              <span>{t('studioPublish')}</span>
            </button>
          </div>
        </div>

        {statusMsg && (
          <div
            className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-sm ${
              statusTone === 'err'
                ? 'border-rose-500/40 bg-rose-950/35 text-rose-100'
                : 'border-violet-500/40 bg-violet-950/35 text-violet-100'
            }`}
          >
            <span>{statusMsg}</span>
            <button onClick={() => setStatusMsg(null)} className="text-zinc-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Existing Cosmetics & Collections Browser */}
          <div className="lg:col-span-3 space-y-4">
            <div className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-violet-400" />
                  <span>
                    {lang === 'pl' ? 'Katalog Studia' : 'Studio Catalog'} ({filteredCatalog.length}/{cosmetics.length})
                  </span>
                </h2>
              </div>

              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-2.5" />
                  <input
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    placeholder={lang === 'pl' ? 'Szukaj kosmetyku...' : 'Search cosmetics...'}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 pl-8 pr-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={catalogCategory}
                    onChange={(e) => setCatalogCategory(e.target.value as 'all' | CosmeticCategory)}
                    className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200"
                  >
                    <option value="all">{lang === 'pl' ? 'Wszystkie' : 'All types'}</option>
                    <option value="capes">Capes</option>
                    <option value="hats">Hats</option>
                    <option value="wings">Wings</option>
                    <option value="auras">Auras</option>
                    <option value="particles">Particles</option>
                  </select>
                  <select
                    value={catalogStatus}
                    onChange={(e) => setCatalogStatus(e.target.value as 'all' | 'published' | 'draft')}
                    className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200"
                  >
                    <option value="all">{lang === 'pl' ? 'Wszystkie statusy' : 'All status'}</option>
                    <option value="published">{lang === 'pl' ? 'Opublikowane' : 'Published'}</option>
                    <option value="draft">{lang === 'pl' ? 'Szkice' : 'Drafts'}</option>
                  </select>
                </div>
              </div>

              <div className="max-h-80 overflow-y-auto space-y-1.5 pr-1">
                {filteredCatalog.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-4 text-center">
                    {lang === 'pl' ? 'Brak kosmetyków pasujących do filtra.' : 'No cosmetics match filter.'}
                  </p>
                ) : (
                  filteredCatalog.map((c) => (
                    <div
                      key={c.id}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs cursor-pointer transition-colors ${
                        editingId === c.id
                          ? 'border-violet-500 bg-violet-950/30'
                          : 'border-zinc-800/80 bg-zinc-900/50 hover:border-zinc-700'
                      }`}
                      onClick={() => loadForEdit(c)}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-3 h-3 rounded-sm shrink-0 border border-white/15"
                          style={{
                            background: `linear-gradient(135deg, ${c.primaryColor}, ${c.secondaryColor}, ${c.accentColor})`,
                          }}
                        />
                        <div className="min-w-0">
                          <p className="font-semibold truncate">{c.name}</p>
                          <p className="text-[11px] font-mono text-zinc-400 truncate">
                            {c.category} · {c.rarity} {c.published ? '' : '· Draft'}
                          </p>
                        </div>
                      </div>
                      {canEdit && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              duplicateToNewDraft(c);
                            }}
                            title={lang === 'pl' ? 'Duplikuj' : 'Duplicate'}
                            className="p-1 text-zinc-500 hover:text-violet-300"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteCosmetic(c.id, c.name);
                            }}
                            title={lang === 'pl' ? 'Usuń kosmetyk' : 'Delete cosmetic'}
                            aria-label={`Delete ${c.name}`}
                            className="p-1 text-zinc-500 hover:text-rose-400 disabled:opacity-40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Collections Quick Create & Delete */}
            <div className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-4 space-y-3">
              <h2 className="text-sm font-semibold flex items-center gap-2">
                <Layers className="w-4 h-4 text-violet-400" />
                <span>
                  {lang === 'pl' ? 'Kolekcje' : 'Collections'} ({collections.length})
                </span>
              </h2>
              <div className="max-h-48 overflow-y-auto space-y-1.5 text-xs pr-1">
                {collections.map((col) => {
                  const count = cosmetics.filter((c) => c.collectionId === col.id).length;
                  return (
                    <div
                      key={col.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold truncate">{col.name}</p>
                        <p className="text-zinc-500 font-mono text-[11px]">
                          {col.limited ? 'Limited' : 'Standard'} · {count} items
                        </p>
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            try {
                              setBusy(true);
                              await deleteCollection(col.id);
                              if (collectionId === col.id) setCollectionId('');
                              showStatus(
                                lang === 'pl'
                                  ? `Usunięto kolekcję „${col.name}”.`
                                  : `Deleted collection "${col.name}".`
                              );
                            } catch (err) {
                              showStatus(err instanceof Error ? err.message : 'Failed to delete collection', 'err');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          title={lang === 'pl' ? 'Usuń kolekcję' : 'Delete collection'}
                          className="p-1 text-zinc-500 hover:text-rose-400 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              {canEdit && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newColName.trim()) return;
                    try {
                      setBusy(true);
                      const created = await createCollection({
                        name: newColName.trim(),
                        limited: true,
                        published: true,
                        cosmeticIds: editingId ? [editingId] : [],
                      });
                      setCollectionId(created.id);
                      setNewColName('');
                      showStatus(
                        lang === 'pl'
                          ? `Utworzono nową kolekcję „${created.name}”.`
                          : `Created collection "${created.name}".`
                      );
                    } catch (err) {
                      showStatus(err instanceof Error ? err.message : 'Failed to create collection', 'err');
                    } finally {
                      setBusy(false);
                    }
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
                    disabled={busy || !newColName.trim()}
                    className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-violet-600 disabled:opacity-40 text-xs font-semibold"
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
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold">
                    {editingId ? (lang === 'pl' ? 'Edytuj kosmetyk' : 'Edit Cosmetic') : t('studioCreateCosmetic')}
                  </h2>
                  {editingId && (
                    <p className="text-[11px] font-mono text-zinc-400">
                      ID: {editingId} · {published ? (lang === 'pl' ? 'Opublikowany' : 'Published') : lang === 'pl' ? 'Szkic' : 'Draft'}
                    </p>
                  )}
                </div>
                {editingId && canEdit && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSave(!published)}
                      title={published ? (lang === 'pl' ? 'Ukryj jako szkic' : 'Unpublish to draft') : lang === 'pl' ? 'Opublikuj' : 'Publish'}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-700 hover:border-violet-500 text-xs"
                    >
                      {published ? <EyeOff className="w-3.5 h-3.5 text-amber-400" /> : <Eye className="w-3.5 h-3.5 text-emerald-400" />}
                      <span>{published ? (lang === 'pl' ? 'Ukryj' : 'Hide') : lang === 'pl' ? 'Opublikuj' : 'Publish'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDeleteCosmetic(editingId, name)}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-500/40 bg-rose-950/30 hover:bg-rose-900/40 text-rose-300 text-xs font-semibold"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{lang === 'pl' ? 'Usuń' : 'Delete'}</span>
                    </button>
                  </div>
                )}
              </div>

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
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="flex-1 flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 hover:border-violet-500 px-2.5 py-2 text-xs font-medium"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{textureDataUrl ? (lang === 'pl' ? 'Zmień PNG' : 'Change PNG') : 'Import Texture'}</span>
                      </button>
                      {textureDataUrl && (
                        <button
                          type="button"
                          onClick={() => setTextureDataUrl(undefined)}
                          title={lang === 'pl' ? 'Usuń teksturę' : 'Clear texture'}
                          className="px-2 rounded-lg border border-zinc-700 hover:border-rose-500 text-zinc-400 hover:text-rose-400"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Custom Render Tuning */}
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div>
                    <label className="flex justify-between text-[11px] text-zinc-400 mb-1">
                      <span>Scale</span>
                      <span className="font-mono text-zinc-200">{cfgScale.toFixed(1)}x</span>
                    </label>
                    <input
                      type="range"
                      min={0.6}
                      max={1.6}
                      step={0.1}
                      value={cfgScale}
                      onChange={(e) => setCfgScale(Number(e.target.value))}
                      className="w-full accent-violet-500"
                    />
                  </div>
                  <div>
                    <label className="flex justify-between text-[11px] text-zinc-400 mb-1">
                      <span>Glow</span>
                      <span className="font-mono text-zinc-200">{cfgGlow.toFixed(1)}</span>
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={2.5}
                      step={0.1}
                      value={cfgGlow}
                      onChange={(e) => setCfgGlow(Number(e.target.value))}
                      className="w-full accent-violet-500"
                    />
                  </div>
                  <div>
                    <label className="flex justify-between text-[11px] text-zinc-400 mb-1">
                      <span>Speed</span>
                      <span className="font-mono text-zinc-200">{cfgSpeed.toFixed(1)}x</span>
                    </label>
                    <input
                      type="range"
                      min={0.3}
                      max={2.5}
                      step={0.1}
                      value={cfgSpeed}
                      onChange={(e) => setCfgSpeed(Number(e.target.value))}
                      className="w-full accent-violet-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-zinc-400 mb-1">Opis (PL)</label>
                    <textarea
                      rows={2}
                      value={descriptionPl}
                      onChange={(e) => setDescriptionPl(e.target.value)}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-zinc-400 mb-1">Description (EN)</label>
                    <textarea
                      rows={2}
                      value={descriptionEn}
                      onChange={(e) => setDescriptionEn(e.target.value)}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-white"
                    />
                  </div>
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

            {/* Assign / Revoke directly on Microsoft Account UUID */}
            <div className="rounded-xl border border-zinc-800 bg-[#0e0e16] p-4 space-y-3">
              <h3 className="text-xs font-semibold flex items-center gap-2 text-zinc-200">
                <UserPlus className="w-4 h-4 text-violet-400" />
                <span>{t('studioAssignToMs')}</span>
              </h3>
              <div className="flex flex-wrap gap-2">
                <select
                  value={assignAccountId}
                  onChange={(e) => setAssignAccountId(e.target.value)}
                  className="flex-1 min-w-[160px] rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                >
                  {accountsPublic.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.minecraftNick} ({a.role})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => handleGrantOrRevokeAccount('grant')}
                  disabled={!canEdit || busy || !assignAccountId}
                  className="px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap"
                >
                  Grant
                </button>
                <button
                  type="button"
                  onClick={() => handleGrantOrRevokeAccount('revoke')}
                  disabled={!canEdit || busy || !assignAccountId || !editingId}
                  title={lang === 'pl' ? 'Odbierz kosmetyk z konta' : 'Revoke from account'}
                  className="flex items-center gap-1 px-3 py-2 rounded-lg border border-zinc-700 hover:border-rose-500 disabled:opacity-40 text-zinc-200 text-xs font-semibold whitespace-nowrap"
                >
                  <UserMinus className="w-3.5 h-3.5" />
                  <span>Revoke</span>
                </button>
              </div>
              {!editingId && (
                <p className="text-[11px] text-zinc-500">
                  {lang === 'pl'
                    ? 'Wskazówka: kliknięcie Grant dla nowego projektu automatycznie zapisze i opublikuje kosmetyk przed nadaniem.'
                    : 'Tip: clicking Grant on an unsaved draft automatically saves and publishes it first.'}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
