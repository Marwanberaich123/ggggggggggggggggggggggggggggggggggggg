import {type ChangeEvent, type FormEvent, useEffect, useRef, useState} from 'react';
import {Check, ImagePlus, Loader2, Pencil, Search, Send, X} from 'lucide-react';
import {Avatar} from './components/Avatar.tsx';
import {CoinIcon} from './components/CoinIcon.tsx';
import {HistoryPanel} from './components/HistoryPanel.tsx';
import {
  INITIAL_DEMO_BALANCE,
  PRESET_AMOUNTS,
  SAMPLE_HANDLES,
  STORAGE_KEYS,
  createDemoProfile,
  createReferenceCode,
  formatCompactFollowers,
  formatNumber,
  formatTimeShort,
  isValidUsername,
  loadStoredBalance,
  loadStoredHistory,
  normalizeUsername,
} from './lib/demo.ts';
import type {CoinTransaction, TikTokProfile} from './types.ts';

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

export default function App() {
  const [balance, setBalance] = useState<number>(() => loadStoredBalance());
  const [history, setHistory] = useState<CoinTransaction[]>(() => loadStoredHistory());

  const [query, setQuery] = useState('');
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [notFoundHandle, setNotFoundHandle] = useState<string | null>(null);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [profile, setProfile] = useState<TikTokProfile | null>(null);

  const [isEditingName, setIsEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lookupSeqRef = useRef(0);
  const debounceTimerRef = useRef<number | null>(null);
  const lastFetchedRef = useRef<string>('');

  const [selectedPreset, setSelectedPreset] = useState<number | null>(110);
  const [customAmount, setCustomAmount] = useState('');

  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<CoinTransaction | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.balance, String(balance));
    } catch {
      // Ignore storage errors
    }
  }, [balance]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(history));
    } catch {
      // Ignore storage errors
    }
  }, [history]);

  const parsedCustom = customAmount.trim() === '' ? null : Number(customAmount);
  const activeAmount =
    parsedCustom !== null && Number.isFinite(parsedCustom) && parsedCustom > 0
      ? Math.floor(parsedCustom)
      : selectedPreset ?? 0;

  function clearPendingDebounce() {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }

  useEffect(() => {
    return () => {
      clearPendingDebounce();
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const clean = normalizeUsername(query);
    if (!clean) {
      clearPendingDebounce();
      lastFetchedRef.current = '';
      setNotFoundHandle(null);
      return;
    }
    if (!isValidUsername(clean) || clean === lastFetchedRef.current) {
      clearPendingDebounce();
      return;
    }
    clearPendingDebounce();
    debounceTimerRef.current = window.setTimeout(() => {
      void lookupUsername(clean, {keepQueryText: true});
    }, 500);
    return () => clearPendingDebounce();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  async function lookupUsername(
    rawInput: string,
    options?: {keepQueryText?: boolean; preserveExistingOnError?: boolean},
  ) {
    const clean = normalizeUsername(rawInput);
    clearPendingDebounce();
    setLookupError(null);
    setNotFoundHandle(null);
    setSendError(null);
    setReceipt(null);
    setIsEditingName(false);

    if (!clean) {
      setLookupError('أدخل اسم المستخدم أولاً.');
      return;
    }

    if (!isValidUsername(clean)) {
      setLookupError('استخدم حروفاً إنجليزية وأرقاماً أو نقطة وشرطة سفلية فقط (من 2 إلى 24 حرفاً).');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++lookupSeqRef.current;
    lastFetchedRef.current = clean;

    if (!options?.keepQueryText) {
      setQuery(clean);
    }
    setIsLookingUp(true);

    try {
      const response = await fetch(
        `/api/tiktok-profile?username=${encodeURIComponent(clean)}`,
        {signal: controller.signal},
      );
      if (seq !== lookupSeqRef.current) return;

      if (response.ok) {
        const data = await response.json();
        if (seq !== lookupSeqRef.current) return;

        if (data?.found && data?.profile) {
          setProfile({
            username: data.profile.username,
            displayName: data.profile.displayName,
            avatarUrl: data.profile.avatarUrl ?? null,
            followers: typeof data.profile.followers === 'number' ? data.profile.followers : null,
            verified: Boolean(data.profile.verified),
            source: 'live',
          });
          setIsLookingUp(false);
          return;
        }

        if (data?.source === 'not_found') {
          if (!options?.preserveExistingOnError) {
            setProfile(null);
            setNotFoundHandle(clean);
          }
          setIsLookingUp(false);
          return;
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
    }

    if (seq !== lookupSeqRef.current) return;
    if (!options?.preserveExistingOnError) {
      setProfile(createDemoProfile(clean));
    }
    setIsLookingUp(false);
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void lookupUsername(query);
  }

  function handlePresetClick(amount: number) {
    setSelectedPreset(amount);
    setCustomAmount('');
    setSendError(null);
    setReceipt(null);
  }

  function handleCustomAmountChange(event: ChangeEvent<HTMLInputElement>) {
    const digitsOnly = event.target.value.replace(/[^0-9]/g, '');
    setCustomAmount(digitsOnly);
    if (digitsOnly !== '') {
      setSelectedPreset(null);
    }
    setSendError(null);
    setReceipt(null);
  }

  function handleStartEditName() {
    if (!profile) return;
    setNameDraft(profile.displayName);
    setIsEditingName(true);
  }

  function handleSaveName() {
    if (!profile) return;
    const trimmed = nameDraft.trim();
    if (trimmed) {
      setProfile({...profile, displayName: trimmed});
    }
    setIsEditingName(false);
  }

  function handleAvatarUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !profile) return;

    if (!file.type.startsWith('image/') || file.size > MAX_UPLOAD_BYTES) {
      setSendError('اختر صورة صالحة بحجم أقل من 2 ميجابايت.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        setProfile((prev) => (prev ? {...prev, avatarUrl: reader.result as string} : prev));
      }
    };
    reader.readAsDataURL(file);
  }

  function handleSendCoins() {
    setSendError(null);

    if (!profile) {
      setLookupError('ابحث عن حساب تيك توك أولاً قبل إرسال العملات.');
      return;
    }

    if (!activeAmount || activeAmount < 1) {
      setSendError('اختر كمية عملات صالحة للإرسال.');
      return;
    }

    if (activeAmount > balance) {
      setSendError('الرصيد التجريبي غير كافٍ لهذه الكمية. يمكنك إعادة تعبئة الرصيد والمحاولة مجدداً.');
      return;
    }

    setIsSending(true);
    const snapshotProfile = profile;
    const snapshotAmount = activeAmount;

    window.setTimeout(() => {
      const tx: CoinTransaction = {
        id: createReferenceCode(),
        username: snapshotProfile.username,
        displayName: snapshotProfile.displayName,
        avatarUrl: snapshotProfile.avatarUrl,
        amount: snapshotAmount,
        createdAt: new Date().toISOString(),
        source: snapshotProfile.source,
      };
      setBalance((prev) => Math.max(0, prev - snapshotAmount));
      setHistory((prev) => [tx, ...prev].slice(0, 50));
      setReceipt(tx);
      setIsSending(false);
    }, 650);
  }

  function handleResetBalance() {
    setBalance(INITIAL_DEMO_BALANCE);
    setSendError(null);
  }

  function handleClearHistory() {
    setHistory([]);
  }

  function handleSelectFromHistory(tx: CoinTransaction) {
    setQuery(tx.username);
    setProfile({
      username: tx.username,
      displayName: tx.displayName,
      avatarUrl: tx.avatarUrl,
      followers: null,
      verified: false,
      source: tx.source,
    });
    setLookupError(null);
    setNotFoundHandle(null);
    setSendError(null);
    setReceipt(null);
    setIsEditingName(false);
    lastFetchedRef.current = tx.username;
    window.scrollTo({top: 0, behavior: 'smooth'});
    void lookupUsername(tx.username, {preserveExistingOnError: true});
  }

  const insufficientBalance = Boolean(activeAmount > 0 && activeAmount > balance);

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F9] text-[#111318]">
      {/* Top Bar (Strict 3-zone contract) */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-[#E5E7EB]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#distribute"
            className="text-lg font-bold tracking-tight text-[#111318] whitespace-nowrap shrink-0"
          >
            موزّع العملات
          </a>

          <nav className="hidden sm:flex items-center gap-6 text-sm font-medium text-[#6B7280]">
            <a
              href="#distribute"
              className="hover:text-[#111318] transition-colors whitespace-nowrap shrink-0"
            >
              توزيع العملات
            </a>
            <a
              href="#history"
              className="hover:text-[#111318] transition-colors whitespace-nowrap shrink-0"
            >
              السجل
            </a>
          </nav>

          <button
            type="button"
            onClick={handleResetBalance}
            className="px-4 py-2 text-xs font-medium text-white bg-[#111318] rounded-lg hover:bg-[#27272A] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111318] focus-visible:ring-offset-2"
          >
            إعادة تعيين الرصيد
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main id="distribute" className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
        {/* Intro Heading */}
        <div className="mb-8 max-w-2xl">
          <h1
            className="text-2xl sm:text-[32px] font-bold tracking-tight text-[#111318] leading-snug"
            style={{textWrap: 'balance'}}
          >
            توزيع عملات تيك توك
          </h1>
          <p className="mt-2 text-[15px] text-[#6B7280] leading-relaxed">
            أدخل اسم المستخدم لعرض صورة واسم الحساب، ثم اختر عدد العملات المطلوبة.
          </p>
        </div>

        {/* 2-Column Balanced Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Primary Column: Search, Account Preview, Coin Selector, Send */}
          <section className="lg:col-span-7 bg-white border border-[#E5E7EB] rounded-xl p-6 sm:p-8 space-y-7">
            {/* Step 1: Username Search */}
            <div>
              <label
                htmlFor="tiktok-username"
                className="block text-sm font-semibold text-[#111318] mb-2.5"
              >
                01. اسم مستخدم تيك توك
              </label>
              <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <span
                    className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-sm font-mono text-[#9CA3AF]"
                    dir="ltr"
                  >
                    @
                  </span>
                  <input
                    id="tiktok-username"
                    type="text"
                    value={query}
                    onChange={(event) => {
                      setQuery(event.target.value);
                      if (lookupError) setLookupError(null);
                    }}
                    placeholder="username"
                    dir="ltr"
                    autoComplete="off"
                    spellCheck={false}
                    className="w-full h-11 pl-8 pr-4 text-sm font-mono text-left bg-[#F9FAFB] border border-[#E5E7EB] rounded-lg text-[#111318] placeholder:text-[#9CA3AF] focus:outline-none focus:bg-white focus:border-[#111318] transition-colors"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isLookingUp}
                  className="h-11 px-5 inline-flex items-center justify-center gap-2 text-sm font-medium text-white bg-[#111318] rounded-lg hover:bg-[#27272A] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111318] focus-visible:ring-offset-2"
                >
                  {isLookingUp ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-subtle-spin" aria-hidden="true" />
                      <span>جارٍ البحث</span>
                    </>
                  ) : (
                    <>
                      <Search className="w-4 h-4" aria-hidden="true" />
                      <span>عرض الحساب</span>
                    </>
                  )}
                </button>
              </form>

              {lookupError && (
                <p className="mt-2 text-xs text-[#DC2626]" role="alert">
                  {lookupError}
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#6B7280]">
                <span>جرّب سريعاً:</span>
                {SAMPLE_HANDLES.map((handle, index) => (
                  <span key={handle} className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void lookupUsername(handle)}
                      className="font-mono text-[#374151] hover:text-[#111318] underline underline-offset-4 decoration-[#D1D5DB] hover:decoration-[#111318] transition-colors"
                      dir="ltr"
                    >
                      @{handle}
                    </button>
                    {index < SAMPLE_HANDLES.length - 1 && (
                      <span aria-hidden="true" className="text-[#D1D5DB]">·</span>
                    )}
                  </span>
                ))}
              </div>
            </div>

            <div className="border-t border-[#F0F1F4]" />

            {/* Account Preview Slot (Flat, no nested card box) */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="text-sm font-semibold text-[#111318]">الحساب المستلم</h2>
                {profile && (
                  <div className="flex items-center gap-3 text-xs text-[#6B7280]">
                    <button
                      type="button"
                      onClick={handleStartEditName}
                      className="inline-flex items-center gap-1 hover:text-[#111318] transition-colors whitespace-nowrap shrink-0"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>تعديل الاسم</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 hover:text-[#111318] transition-colors whitespace-nowrap shrink-0"
                    >
                      <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>تغيير الصورة</span>
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleAvatarUpload}
                      className="sr-only"
                    />
                  </div>
                )}
              </div>

              {isLookingUp ? (
                <div className="flex items-center gap-4 py-3 animate-pulse">
                  <div className="w-16 h-16 rounded-full bg-[#ECEEF2] shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-40 rounded bg-[#ECEEF2]" />
                    <div className="h-3 w-28 rounded bg-[#ECEEF2]" />
                  </div>
                </div>
              ) : profile ? (
                <div className="flex items-center gap-4 py-2 animate-fade-up">
                  <Avatar
                    src={profile.avatarUrl}
                    displayName={profile.displayName}
                    username={profile.username}
                    size="lg"
                  />
                  <div className="min-w-0 flex-1">
                    {isEditingName ? (
                      <div className="flex items-center gap-2 max-w-sm">
                        <input
                          type="text"
                          value={nameDraft}
                          onChange={(event) => setNameDraft(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') handleSaveName();
                            if (event.key === 'Escape') setIsEditingName(false);
                          }}
                          autoFocus
                          className="flex-1 h-9 px-3 text-sm bg-[#F9FAFB] border border-[#111318] rounded-lg focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleSaveName}
                          aria-label="حفظ الاسم"
                          className="h-9 w-9 inline-flex items-center justify-center rounded-lg bg-[#111318] text-white hover:bg-[#27272A]"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsEditingName(false)}
                          aria-label="إلغاء"
                          className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-[#E5E7EB] text-[#6B7280] hover:text-[#111318]"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-lg font-semibold text-[#111318] truncate">
                          {profile.displayName}
                        </p>
                      </div>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-[#6B7280]">
                      <span className="font-mono" dir="ltr">@{profile.username}</span>
                      {profile.followers !== null && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {formatCompactFollowers(profile.followers)} متابع
                          </span>
                        </>
                      )}
                      {profile.verified && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>موثّق</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{profile.source === 'live' ? 'بيانات الحساب' : 'معاينة تجريبية'}</span>
                    </div>
                  </div>
                </div>
              ) : notFoundHandle ? (
                <div className="flex items-center justify-between gap-4 py-3 animate-fade-up">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="w-16 h-16 rounded-full bg-[#FEF2F2] border border-[#FECACA] flex items-center justify-center shrink-0">
                      <X className="w-5 h-5 text-[#DC2626]" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#111318]">
                        لم يُعثر على حساب باسم{' '}
                        <span className="font-mono" dir="ltr">@{notFoundHandle}</span>
                      </p>
                      <p className="mt-0.5 text-[13px] text-[#6B7280]">
                        تأكد من صحة اليوزرنيم على تيك توك لعرض صورته واسمه.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfile(createDemoProfile(notFoundHandle));
                      setNotFoundHandle(null);
                    }}
                    className="text-xs font-medium text-[#374151] hover:text-[#111318] underline underline-offset-4 whitespace-nowrap shrink-0"
                  >
                    معاينة يدوية
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-4 py-3 text-[#6B7280]">
                  <div className="w-16 h-16 rounded-full bg-[#F3F4F6] border border-dashed border-[#D1D5DB] flex items-center justify-center shrink-0">
                    <Search className="w-5 h-5 text-[#9CA3AF]" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-[#374151]">لم يتم تحديد حساب بعد</p>
                    <p className="mt-0.5 text-[13px] text-[#6B7280]">
                      ستظهر هنا صورة الحساب واسمه الكامل فور إدخال اليوزرنيم.
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="border-t border-[#F0F1F4]" />

            {/* Step 2: Coin Amount Selection */}
            <div>
              <div className="flex items-baseline justify-between gap-2 mb-3">
                <h2 className="text-sm font-semibold text-[#111318]">02. اختر عدد العملات</h2>
                <span className="text-xs text-[#6B7280] font-mono tabular-nums">
                  المتاح: {formatNumber(balance)}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {PRESET_AMOUNTS.map((amount) => {
                  const isSelected = customAmount.trim() === '' && selectedPreset === amount;
                  return (
                    <button
                      key={amount}
                      type="button"
                      onClick={() => handlePresetClick(amount)}
                      aria-pressed={isSelected}
                      className={`h-14 px-4 rounded-lg border flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111318] ${
                        isSelected
                          ? 'bg-[#FFFBEB] border-[#D97706] text-[#111318]'
                          : 'bg-white border-[#E5E7EB] text-[#111318] hover:border-[#9CA3AF] hover:bg-[#F9FAFB]'
                      }`}
                    >
                      <CoinIcon className="w-5 h-5 shrink-0" />
                      <span className="text-base font-semibold font-mono tabular-nums">
                        {formatNumber(amount)}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-3">
                <label htmlFor="custom-amount" className="sr-only">
                  كمية مخصصة
                </label>
                <div className="relative">
                  <input
                    id="custom-amount"
                    type="text"
                    inputMode="numeric"
                    value={customAmount}
                    onChange={handleCustomAmountChange}
                    placeholder="أو أدخل كمية مخصصة (مثال: 250)"
                    className="w-full h-11 px-4 text-sm bg-[#F9FAFB] border border-[#E5E7EB] rounded-lg text-[#111318] placeholder:text-[#9CA3AF] focus:outline-none focus:bg-white focus:border-[#111318] transition-colors font-mono tabular-nums"
                  />
                  {customAmount !== '' && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomAmount('');
                        setSelectedPreset(110);
                      }}
                      aria-label="مسح الكمية المخصصة"
                      className="absolute inset-y-0 left-3 flex items-center text-[#9CA3AF] hover:text-[#111318]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Step 3: Action & Receipt */}
            <div className="pt-1 space-y-3">
              {sendError && (
                <div
                  role="alert"
                  className="text-[13px] text-[#DC2626] flex flex-wrap items-center justify-between gap-2"
                >
                  <span>{sendError}</span>
                  {insufficientBalance && (
                    <button
                      type="button"
                      onClick={handleResetBalance}
                      className="underline underline-offset-4 font-medium text-[#111318] whitespace-nowrap shrink-0"
                    >
                      تعبئة الرصيد الآن
                    </button>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={handleSendCoins}
                disabled={isSending || !profile || activeAmount < 1 || insufficientBalance}
                className="w-full h-12 px-6 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#111318] rounded-lg hover:bg-[#27272A] disabled:bg-[#D1D5DB] disabled:text-[#6B7280] disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111318] focus-visible:ring-offset-2"
              >
                {isSending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-subtle-spin" aria-hidden="true" />
                    <span>جارٍ إرسال العملات...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4 rotate-180" aria-hidden="true" />
                    <span className="tabular-nums">
                      {activeAmount > 0
                        ? `إرسال ${formatNumber(activeAmount)} عملة`
                        : 'اختر عدد العملات للإرسال'}
                    </span>
                  </>
                )}
              </button>

              {receipt && (
                <div
                  role="status"
                  className="pt-4 border-t border-[#F0F1F4] flex items-start justify-between gap-4 animate-fade-up"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="mt-0.5 w-6 h-6 rounded-full bg-[#DCFCE7] text-[#16A34A] flex items-center justify-center shrink-0">
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 text-sm">
                      <p className="font-semibold text-[#111318]">
                        تم إرسال{' '}
                        <span className="font-mono tabular-nums">
                          {formatNumber(receipt.amount)}
                        </span>{' '}
                        عملة إلى {receipt.displayName}
                      </p>
                      <p className="mt-0.5 text-xs text-[#6B7280]">
                        <span className="font-mono" dir="ltr">@{receipt.username}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span className="font-mono">{receipt.id}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{formatTimeShort(receipt.createdAt)}</span>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReceipt(null)}
                    aria-label="إغلاق الإشعار"
                    className="text-[#9CA3AF] hover:text-[#111318] shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Secondary Column: Demo Balance & History */}
          <div className="lg:col-span-5">
            <HistoryPanel
              balance={balance}
              history={history}
              onResetBalance={handleResetBalance}
              onClearHistory={handleClearHistory}
              onSelectRecipient={handleSelectFromHistory}
            />
          </div>
        </div>
      </main>

      {/* Clean Minimal Footer */}
      <footer className="border-t border-[#E5E7EB] bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#6B7280]">
          <p>وضع تجريبي فقط — لا يتم إرسال أو خصم عملات حقيقية أو طلب أي بيانات سرية.</p>
          <p className="font-mono tabular-nums">موزّع العملات</p>
        </div>
      </footer>
    </div>
  );
}
