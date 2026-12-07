import React, { useState, useEffect, useRef } from 'react';
import {
  RotateCcw,
  Download,
  X,
  CheckCircle2,
  AlertCircle,
  PenTool,
  Eraser,
  Sparkles,
  ShieldCheck,
  Building2,
  Calendar,
  Phone,
  MapPin,
  FileText,
  BadgeCheck,
} from 'lucide-react';
import html2canvas from 'html2canvas-pro';
import jsPDF from 'jspdf';
import { Member, Refund } from '../types';
import { recordRefund } from '../services/firebaseService';
import mzaLogo from '../assets/images/mza-logo.png';
import {
  formatDateDisplay,
  formatPKR,
  getTodayKarachiDate,
  numberToWordsEnglish,
  numberToWordsUrdu,
} from '../utils/calculations';

interface RefundFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  member?: Member | null;
  members?: Member[];
  existingRefund?: Refund | null;
  currentUserEmail?: string;
  onRefundSuccess?: (refund: Refund) => void;
}

let cachedArabicFontBase64: string | null = null;

async function getEmbeddedArabicFontBase64(): Promise<string> {
  if (cachedArabicFontBase64) return cachedArabicFontBase64;
  try {
    const res = await fetch('/fonts/NotoNaskhArabic-Regular.ttf');
    if (!res.ok) return '';
    const arrayBuffer = await res.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const chunks: string[] = [];
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.byteLength; i += chunkSize) {
      const sub = bytes.subarray(i, i + chunkSize);
      chunks.push(String.fromCharCode(...sub));
    }
    cachedArabicFontBase64 = window.btoa(chunks.join(''));
    return cachedArabicFontBase64;
  } catch (e) {
    console.warn('Failed to load embedded Arabic/Urdu font for jsPDF:', e);
    return '';
  }
}

async function ensureUrduFontsLoaded(): Promise<void> {
  if (typeof window === 'undefined') return;
  if ('fonts' in document) {
    try {
      const fontFaces = [
        new FontFace('Noto Nastaliq Urdu', 'url(/fonts/NotoNastaliqUrdu-Regular.ttf)', { weight: '400' }),
        new FontFace('Noto Nastaliq Urdu', 'url(/fonts/NotoNastaliqUrdu-Regular.ttf)', { weight: '700' }),
        new FontFace('Noto Naskh Arabic', 'url(/fonts/NotoNaskhArabic-Regular.ttf)', { weight: '400' }),
        new FontFace('Noto Naskh Arabic', 'url(/fonts/NotoNaskhArabic-Regular.ttf)', { weight: '700' }),
      ];
      await Promise.all(
        fontFaces.map(async (f) => {
          try {
            const loaded = await f.load();
            document.fonts.add(loaded);
          } catch {
            // Already added or cached
          }
        })
      );
    } catch (err) {
      console.warn('FontFace registration error:', err);
    }
    await document.fonts.ready;
  }
}

export const RefundFormModal: React.FC<RefundFormModalProps> = ({
  isOpen,
  onClose,
  member,
  members = [],
  existingRefund = null,
  currentUserEmail = 'admin',
  onRefundSuccess,
}) => {
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const activeMember =
    member ||
    (selectedMemberId ? members.find((m) => m.id === selectedMemberId) || null : null);
  // All inputs start empty as explicitly required by user
  const [voucherNumber, setVoucherNumber] = useState('');
  const [refundDate, setRefundDate] = useState('');

  // Member Identification (Empty by default)
  const [memberName, setMemberName] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [cnic, setCnic] = useState('');
  const [memberNumber, setMemberNumber] = useState('');
  const [groupNumber, setGroupNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [area, setArea] = useState('');

  // Salutation & Financials
  const [salutationName, setSalutationName] = useState('');
  const [salutationFather, setSalutationFather] = useState('');
  const [totalCollectedAmount, setTotalCollectedAmount] = useState('');
  const [amountInWordsEnglish, setAmountInWordsEnglish] = useState('');
  const [amountInWordsUrdu, setAmountInWordsUrdu] = useState('');
  const [receivedFigure, setReceivedFigure] = useState('');
  const [receivedWords, setReceivedWords] = useState('');

  // Refund description & reason
  const [qistDescription, setQistDescription] = useState('');
  const [refundReason, setRefundReason] = useState('');

  // Undertaking & Member Feedback
  const [memberFeedback, setMemberFeedback] = useState('');

  // Committee Summary
  const [registrationDate, setRegistrationDate] = useState('');
  const [committeePeriod, setCommitteePeriod] = useState('');
  const [monthlyInstallment, setMonthlyInstallment] = useState('');
  const [totalReceivedFigure, setTotalReceivedFigure] = useState('');
  const [totalRefundFigure, setTotalRefundFigure] = useState('');

  // Signatures
  const [issueDate, setIssueDate] = useState('');
  const [adminSignature, setAdminSignature] = useState('');
  const [memberSignature, setMemberSignature] = useState('');
  const [activeSignTarget, setActiveSignTarget] = useState<'admin' | 'member' | null>(null);

  // Status & Loaders
  const [earlyExitConfirmed, setEarlyExitConfirmed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Signature canvas
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  // Form paper capture ref
  const formPrintRef = useRef<HTMLDivElement | null>(null);

  const fillFormFromMember = (target: Member, silent: boolean = false) => {
    const formattedDate = formatDateDisplay(getTodayKarachiDate());
    const autoVoucher = `MZA-REF-${Date.now().toString().slice(-4)}`;

    setVoucherNumber(autoVoucher);
    setRefundDate(formattedDate);
    setMemberName(target.fullName || '');
    setFatherName(target.fatherName || '');
    setCnic(target.cnic || '');
    setMemberNumber(target.memberNumber || '');
    setGroupNumber(target.groupNumber || (target.memberNumber ? `#GRP-${target.memberNumber.replace(/\D/g, '')}` : ''));
    setPhone(target.mobile || '');
    setAddress(target.address || '');
    setArea('کراچی / Karachi');

    setSalutationName(target.fullName || '');
    setSalutationFather(target.fatherName || '');

    const amt = String(Number(target.paidAmount) || 0);
    handleAmountChange(amt);

    setQistDescription(`قسط نمبر 1 تا ${target.planMonths || 24} (مکمل امانت شدہ رقم کی واپسی)`);
    setRefundReason('Member request / Committee plan cancellation voucher');
    setMemberFeedback('انتظامیہ کے احسن سلوک اور بروقت امانت کی واپسی پر مکمل مطمئن ہوں۔');

    setRegistrationDate(target.joiningDate || (target.createdAt ? target.createdAt.split('T')[0] : ''));
    setCommitteePeriod(`${target.planMonths || 24} ماہ (Months)`);
    setMonthlyInstallment(String(target.monthlyInstallment || 5000));
    setTotalReceivedFigure(amt);
    setTotalRefundFigure(amt);
    setIssueDate(formattedDate);
    setAdminSignature('Abdul Shakoor Madni (Admin)');
    if (!silent) {
      setStatusMessage({ type: 'success', text: 'Form Auto-filled with member details successfully.' });
    }
  };

  const resetAllFields = (withDefaults: boolean = false) => {
    const formattedDate = withDefaults ? formatDateDisplay(getTodayKarachiDate()) : '';
    const autoVoucher = withDefaults ? `MZA-REF-${Date.now().toString().slice(-4)}` : '';
    setVoucherNumber(autoVoucher);
    setRefundDate(formattedDate);
    setMemberName('');
    setFatherName('');
    setCnic('');
    setMemberNumber('');
    setGroupNumber('');
    setPhone('');
    setAddress('');
    setArea('');
    setSalutationName('');
    setSalutationFather('');
    setTotalCollectedAmount('');
    setAmountInWordsEnglish('');
    setAmountInWordsUrdu('');
    setReceivedFigure('');
    setReceivedWords('');
    setQistDescription('');
    setRefundReason('');
    setMemberFeedback('');
    setRegistrationDate('');
    setCommitteePeriod('');
    setMonthlyInstallment('');
    setTotalReceivedFigure('');
    setTotalRefundFigure('');
    setIssueDate(formattedDate);
    setAdminSignature('');
    setMemberSignature('');
    setEarlyExitConfirmed(false);
    setStatusMessage(null);
  };

  // Lock background body scroll and initialize form cleanly on open / member / existingRefund change
  useEffect(() => {
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    const originalTouchAction = document.body.style.touchAction;
    document.body.style.overflow = 'hidden';
    document.body.style.touchAction = 'none';

    if (existingRefund) {
      const linkedMember = members.find((m) => m.id === existingRefund.memberId) || member || null;
      setSelectedMemberId(existingRefund.memberId || linkedMember?.id || '');
      const amtStr = String(Number(existingRefund.refundAmount) || 0);
      setVoucherNumber(existingRefund.refundVoucherNumber || `MZA-REF-${existingRefund.id.slice(-4)}`);
      setRefundDate(existingRefund.refundDate || formatDateDisplay(existingRefund.createdAt));
      setIssueDate(existingRefund.refundDate || formatDateDisplay(existingRefund.createdAt));
      setMemberName(existingRefund.memberName || linkedMember?.fullName || '');
      setFatherName(existingRefund.fatherName || linkedMember?.fatherName || '');
      setCnic(existingRefund.cnic || linkedMember?.cnic || '');
      setMemberNumber(existingRefund.memberNumber || linkedMember?.memberNumber || '');
      setGroupNumber(existingRefund.groupNumber || linkedMember?.groupNumber || '');
      setPhone(existingRefund.phone || linkedMember?.mobile || '');
      setAddress(existingRefund.address || linkedMember?.address || '');
      setArea(existingRefund.area || '');
      setSalutationName(existingRefund.memberName || linkedMember?.fullName || '');
      setSalutationFather(existingRefund.fatherName || linkedMember?.fatherName || '');
      setTotalCollectedAmount(amtStr);
      setReceivedFigure(amtStr);
      setTotalReceivedFigure(amtStr);
      setTotalRefundFigure(amtStr);
      setAmountInWordsEnglish(
        existingRefund.refundAmountInWordsEnglish || numberToWordsEnglish(Number(existingRefund.refundAmount) || 0)
      );
      setAmountInWordsUrdu(
        existingRefund.refundAmountInWordsUrdu || numberToWordsUrdu(Number(existingRefund.refundAmount) || 0)
      );
      setReceivedWords(
        existingRefund.refundAmountInWordsUrdu || numberToWordsUrdu(Number(existingRefund.refundAmount) || 0)
      );
      setQistDescription(existingRefund.installmentsDescription || '');
      setRefundReason(existingRefund.reason || '');
      setMemberFeedback(existingRefund.memberFeedback || '');
      setRegistrationDate(linkedMember?.joiningDate || '');
      setCommitteePeriod(linkedMember ? `${linkedMember.planMonths} ماہ (Months)` : '');
      setMonthlyInstallment(linkedMember ? String(linkedMember.monthlyInstallment) : '');
      setAdminSignature(existingRefund.adminSignature || '');
      setMemberSignature(existingRefund.memberSignature || '');
      setEarlyExitConfirmed(false);
      setStatusMessage(null);
    } else if (member) {
      setSelectedMemberId(member.id);
      fillFormFromMember(member, true);
      setEarlyExitConfirmed(false);
      setStatusMessage(null);
    } else {
      setSelectedMemberId('');
      resetAllFields(true);
    }

    return () => {
      document.body.style.overflow = originalOverflow;
      document.body.style.touchAction = originalTouchAction;
    };
  }, [isOpen, member?.id, existingRefund?.id]);

  if (!isOpen) return null;

  // Auto-fill words helper when amount changes (Source of Truth for Urdu & English Words)
  const handleAmountChange = (val: string) => {
    setTotalCollectedAmount(val);
    setReceivedFigure(val);
    setTotalRefundFigure(val);
    const clean = val.replace(/,/g, '').trim();
    if (!clean) {
      setAmountInWordsEnglish('');
      setAmountInWordsUrdu('');
      setReceivedWords('');
      return;
    }
    const num = Number(clean);
    if (!isNaN(num)) {
      if (num === 0) {
        setAmountInWordsEnglish('Zero Only');
        const zeroUrdu = numberToWordsUrdu(0);
        setAmountInWordsUrdu(zeroUrdu);
        setReceivedWords(zeroUrdu);
      } else if (num > 0) {
        setAmountInWordsEnglish(numberToWordsEnglish(num));
        const urduWords = numberToWordsUrdu(num);
        setAmountInWordsUrdu(urduWords);
        setReceivedWords(urduWords);
      }
    }
  };

  const handleReceivedFigureChange = (val: string) => {
    setReceivedFigure(val);
    const clean = val.replace(/,/g, '').trim();
    if (!clean) {
      setReceivedWords('');
      return;
    }
    const num = Number(clean);
    if (!isNaN(num)) {
      setReceivedWords(numberToWordsUrdu(num));
    }
  };

  // Quick fill from selected member details for admin convenience
  const handleAutofillFromMember = () => {
    if (!activeMember) {
      setStatusMessage({
        type: 'error',
        text: 'برائے مہربانی پہلے فہرست سے کسی رجسٹرڈ ممبر کا انتخاب کریں (Please select a registered member first).',
      });
      return;
    }
    fillFormFromMember(activeMember, false);
  };

  // Clear all fields
  const handleClearAll = () => {
    resetAllFields(false);
  };

  // Canvas Drawing Handlers
  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    setIsDrawing(true);
    const rect = canvas.getBoundingClientRect();
    const x = 'touches' in e ? e.touches[0].clientX - rect.left : e.clientX - rect.left;
    const y = 'touches' in e ? e.touches[0].clientY - rect.top : e.clientY - rect.top;
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = 'touches' in e ? e.touches[0].clientX - rect.left : e.clientX - rect.left;
    const y = 'touches' in e ? e.touches[0].clientY - rect.top : e.clientY - rect.top;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#064E3B';
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const saveCanvasSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    if (activeSignTarget === 'admin') {
      setAdminSignature(dataUrl);
    } else if (activeSignTarget === 'member') {
      setMemberSignature(dataUrl);
    }
    setActiveSignTarget(null);
  };

  // Download PDF Form with complex-script Urdu shaping & embedded font support
  const handleDownloadPDF = async () => {
    if (!formPrintRef.current) return;
    try {
      setIsDownloadingPdf(true);
      setStatusMessage({ type: 'success', text: 'Generating A4 PDF voucher...' });

      const element = formPrintRef.current;

      // Ensure printable container has dynamic height and overflow visible during export
      const originalHeight = element.style.height;
      const originalOverflow = element.style.overflow;
      const originalMaxHeight = element.style.maxHeight;

      element.style.height = 'auto';
      element.style.overflow = 'visible';
      element.style.maxHeight = 'none';

      // 1. Ensure all custom fonts (especially Noto Nastaliq Urdu & Noto Naskh Arabic) are loaded
      await ensureUrduFontsLoaded();

      // 2. Fetch base64 of embedded Unicode font for jsPDF VFS
      const embeddedFontBase64 = await getEmbeddedArabicFontBase64();

      // 3. Collect field coordinates relative to the container for the selectable text layer
      const elementRect = element.getBoundingClientRect();
      interface SelectableField {
        val: string;
        isUrdu: boolean;
        relX: number;
        relY: number;
        relW: number;
        relH: number;
        fontSize: number;
        textAlign: string;
      }
      const selectableFields: SelectableField[] = [];
      const liveInputs = element.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea');

      liveInputs.forEach((liveInput) => {
        const val = liveInput.value?.trim() || '';
        if (val) {
          const rect = liveInput.getBoundingClientRect();
          const comp = window.getComputedStyle(liveInput);
          const hasUrdu = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(val);
          selectableFields.push({
            val: liveInput.value,
            isUrdu: hasUrdu,
            relX: (rect.left - elementRect.left) / Math.max(1, elementRect.width),
            relY: (rect.top - elementRect.top) / Math.max(1, elementRect.height),
            relW: rect.width / Math.max(1, elementRect.width),
            relH: rect.height / Math.max(1, elementRect.height),
            fontSize: parseFloat(comp.fontSize) || 11,
            textAlign: comp.textAlign || (hasUrdu ? 'right' : 'left'),
          });
        }
      });

      const cleanVoucher = (voucherNumber || memberNumber || memberName || 'Voucher').replace(/[^a-zA-Z0-9_-]/g, '_');
      const filename = `MZA-Refund-Voucher-${cleanVoucher}.pdf`;

      try {
        const canvas = await html2canvas(element, {
          scale: 2,
          scrollY: 0,
          useCORS: true,
          windowWidth: 1200,
          backgroundColor: '#ffffff',
          logging: false,
          onclone: async (clonedDoc, clonedElement) => {
            // Fix A4 container width in the clone so layout is deterministic regardless of device screen size
            clonedElement.style.width = '800px';
            clonedElement.style.maxWidth = '800px';
            clonedElement.style.minWidth = '800px';
            clonedElement.style.boxSizing = 'border-box';
            clonedElement.style.margin = '0 auto';

            // A. Inject @font-face rules into cloned iframe document head
            const styleEl = clonedDoc.createElement('style');
            styleEl.textContent = `
              @font-face {
                font-family: 'Noto Nastaliq Urdu';
                src: url('/fonts/NotoNastaliqUrdu-Regular.ttf') format('truetype');
                font-weight: 400;
                font-style: normal;
              }
              @font-face {
                font-family: 'Noto Nastaliq Urdu';
                src: url('/fonts/NotoNastaliqUrdu-Regular.ttf') format('truetype');
                font-weight: 700;
                font-style: normal;
              }
              @font-face {
                font-family: 'Noto Naskh Arabic';
                src: url('/fonts/NotoNaskhArabic-Regular.ttf') format('truetype');
                font-weight: 400;
                font-style: normal;
              }
              @font-face {
                font-family: 'Noto Naskh Arabic';
                src: url('/fonts/NotoNaskhArabic-Regular.ttf') format('truetype');
                font-weight: 700;
                font-style: normal;
              }
              .cloned-form-field-replacement {
                box-sizing: border-box !important;
                letter-spacing: 0 !important;
                word-break: break-word !important;
                line-height: 2.7 !important;
              }
            `;
            clonedDoc.head.appendChild(styleEl);

            if (clonedDoc.fonts) {
              try {
                await clonedDoc.fonts.ready;
              } catch {
                // Continue if already ready
              }
            }

            // B. Replace inputs and textareas in the cloned DOM with block-level styled elements.
            // Using display: block with direction: rtl and text-align: right guarantees that
            // html2canvas-pro anchors text ranges solidly to the right border with comfortable 14px padding.
            const clonedInputs = clonedElement.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea');
            const sourceInputs = element.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea');

            for (let i = 0; i < clonedInputs.length; i++) {
              const clonedInput = clonedInputs[i];
              const sourceInput = sourceInputs[i];
              if (!clonedInput || !sourceInput) continue;

              const val = sourceInput.value ?? '';
              const isTextarea = sourceInput.tagName.toLowerCase() === 'textarea';
              const computed = window.getComputedStyle(sourceInput);

              const replacement = clonedDoc.createElement('div');
              replacement.className = `${sourceInput.className} cloned-form-field-replacement`;

              const heightPx = sourceInput.offsetHeight > 0 ? sourceInput.offsetHeight : (parseFloat(computed.height) || 30);
              const isFullWidth = sourceInput.classList.contains('w-full') || computed.width.includes('%') || !sourceInput.style.width;

              replacement.style.boxSizing = 'border-box';
              replacement.style.display = 'block';

              // If the input is full-width (inside grid/flex cells), set 100% so it never overflows or touches siblings
              if (isFullWidth) {
                replacement.style.width = '100%';
                replacement.style.maxWidth = '100%';
                replacement.style.minWidth = '0';
              } else {
                const widthPx = sourceInput.offsetWidth > 0 ? sourceInput.offsetWidth : parseFloat(computed.width);
                replacement.style.width = `${widthPx}px`;
                replacement.style.maxWidth = '100%';
              }

              // Copy live computed colors, borders, typography
              replacement.style.margin = computed.margin;
              replacement.style.border = computed.border;
              replacement.style.borderRadius = computed.borderRadius;
              replacement.style.backgroundColor = computed.backgroundColor;
              replacement.style.color = computed.color;
              replacement.style.fontSize = computed.fontSize;
              replacement.style.fontWeight = computed.fontWeight;

              // Script and direction detection
              const hasUrdu = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(val);
              const isRtl = sourceInput.getAttribute('dir') === 'rtl' ||
                            sourceInput.classList.contains('text-right') ||
                            computed.direction === 'rtl' ||
                            computed.textAlign === 'right' ||
                            hasUrdu;
              const isCenter = sourceInput.classList.contains('text-center') || computed.textAlign === 'center';

              if (isRtl) {
                replacement.setAttribute('dir', 'rtl');
                replacement.style.direction = 'rtl';
                replacement.style.textAlign = 'right';
                // Comfortable right padding between 12px and 16px (14px)
                replacement.style.paddingRight = '14px';
                replacement.style.paddingLeft = '8px';
              } else if (isCenter) {
                replacement.setAttribute('dir', 'ltr');
                replacement.style.direction = 'ltr';
                replacement.style.textAlign = 'center';
                replacement.style.paddingLeft = '6px';
                replacement.style.paddingRight = '6px';
              } else {
                replacement.setAttribute('dir', 'ltr');
                replacement.style.direction = 'ltr';
                replacement.style.textAlign = 'left';
                replacement.style.paddingLeft = '10px';
                replacement.style.paddingRight = '8px';
              }

              if (isTextarea) {
                replacement.style.minHeight = `${heightPx}px`;
                replacement.style.height = 'auto';
                replacement.style.paddingTop = computed.paddingTop || '6px';
                replacement.style.paddingBottom = computed.paddingBottom || '6px';
                replacement.style.whiteSpace = 'pre-wrap';
                replacement.style.wordBreak = 'break-word';
                replacement.style.overflow = 'visible';
                replacement.style.lineHeight = '2.7';
              } else {
                replacement.style.minHeight = `${heightPx}px`;
                replacement.style.height = 'auto';
                replacement.style.paddingTop = computed.paddingTop || '2px';
                replacement.style.paddingBottom = computed.paddingBottom || '2px';
                replacement.style.whiteSpace = 'pre-wrap';
                replacement.style.wordBreak = 'break-word';
                replacement.style.overflow = 'visible';
                replacement.style.lineHeight = '2.7';
              }

              // Prioritize embedded Urdu/Arabic Unicode fonts with fallback
              replacement.style.fontFamily = `'Noto Nastaliq Urdu', 'Noto Naskh Arabic', 'Noto Sans Arabic', ${computed.fontFamily}`;
              replacement.style.letterSpacing = '0px';

              if (val.trim()) {
                replacement.textContent = val.trim();
              } else {
                // Empty inputs remain clean with original border/background without collapsing
                replacement.innerHTML = '&nbsp;';
                replacement.style.color = 'transparent';
              }

              clonedInput.parentNode?.replaceChild(replacement, clonedInput);
            }

            // C. Synchronize PDF selectable text layer coordinates with exact cloned positions
            selectableFields.length = 0;
            const clonedContainerRect = clonedElement.getBoundingClientRect();
            const clonedReplacements = clonedElement.querySelectorAll<HTMLElement>('.cloned-form-field-replacement');

            clonedReplacements.forEach((repEl) => {
              const text = repEl.textContent?.trim() || '';
              if (!text || text === '\u00A0') return;
              const repRect = repEl.getBoundingClientRect();
              const hasUrdu = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text);
              const repComp = window.getComputedStyle(repEl);
              selectableFields.push({
                val: text,
                isUrdu: hasUrdu,
                relX: (repRect.left - clonedContainerRect.left) / Math.max(1, clonedContainerRect.width),
                relY: (repRect.top - clonedContainerRect.top) / Math.max(1, clonedContainerRect.height),
                relW: repRect.width / Math.max(1, clonedContainerRect.width),
                relH: repRect.height / Math.max(1, clonedContainerRect.height),
                fontSize: parseFloat(repComp.fontSize) || 11,
                textAlign: repComp.textAlign || (hasUrdu ? 'right' : 'left'),
              });
            });
          },
        });

        const imgData = canvas.toDataURL('image/jpeg', 0.98);
        const pdf = new jsPDF({
          orientation: 'portrait',
          unit: 'mm',
          format: 'a4',
        });

        // Embed Unicode Urdu/Arabic font into jsPDF VFS for standalone portability
        if (embeddedFontBase64) {
          try {
            pdf.addFileToVFS('NotoNaskhArabic.ttf', embeddedFontBase64);
            pdf.addFont('NotoNaskhArabic.ttf', 'NotoNaskhArabic', 'normal');
          } catch (fontErr) {
            console.warn('jsPDF font registration notice:', fontErr);
          }
        }

        const pageWidth = pdf.internal.pageSize.getWidth();
        const pageHeight = pdf.internal.pageSize.getHeight();
        const margin = 5;
        const printW = pageWidth - margin * 2;
        const printH = pageHeight - margin * 2;
        const scale = Math.min(printW / canvas.width, printH / canvas.height);
        const renderW = canvas.width * scale;
        const renderH = canvas.height * scale;
        const xOffset = margin + (printW - renderW) / 2;
        const yOffset = margin + (printH - renderH) / 2;

        // Visual high-resolution render preserving full Nastaliq cursive typography, signatures, and badges
        pdf.addImage(imgData, 'JPEG', xOffset, yOffset, renderW, renderH, undefined, 'FAST');

        // Embed real selectable Unicode text layer for all filled fields (Requirement 9)
        if (selectableFields.length > 0) {
          try {
            if (embeddedFontBase64) {
              pdf.setFont('NotoNaskhArabic', 'normal');
            }
            selectableFields.forEach((field) => {
              const pdfFieldX = xOffset + field.relX * renderW;
              const pdfFieldY = yOffset + field.relY * renderH;
              const pdfFieldW = field.relW * renderW;
              const pdfFieldH = field.relH * renderH;
              // Right padding offset in PDF mm (~2.5mm corresponds to ~14px right padding on canvas)
              const textX = field.textAlign === 'right' || field.isUrdu ? (pdfFieldX + pdfFieldW - 2.5) : (pdfFieldX + 1.5);
              const textY = pdfFieldY + pdfFieldH * 0.7;

              pdf.text(field.val, textX, textY, {
                align: field.textAlign === 'right' || field.isUrdu ? 'right' : 'left',
                renderingMode: 'invisible',
                maxWidth: Math.max(10, pdfFieldW - 4),
              });
            });
          } catch (txtErr) {
            console.warn('Selectable text layer note:', txtErr);
          }
        }

        pdf.save(filename);
      } finally {
        // Restore container styles
        element.style.height = originalHeight;
        element.style.overflow = originalOverflow;
        element.style.maxHeight = originalMaxHeight;
      }

      setStatusMessage({ type: 'success', text: `PDF Downloaded: ${filename} (A4 Official Page)` });
    } catch (err: any) {
      console.error('PDF generation error:', err);
      setStatusMessage({ type: 'error', text: 'PDF generate nahi ho saka. Baraye mehrbani dubara koshish karein.' });
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  // Save Record into Firestore
  const handleSaveRecord = async (): Promise<boolean> => {
    if (existingRefund) {
      setStatusMessage({
        type: 'error',
        text: 'یہ ریفنڈ ریکارڈ پہلے ہی محفوظ ہو چکا ہے۔ آپ ڈاؤنلوڈ پی ڈی ایف بٹن استعمال کر سکتے ہیں۔',
      });
      return false;
    }

    if (!activeMember) {
      setStatusMessage({
        type: 'error',
        text: 'ڈیٹابیس میں ریفنڈ محفوظ کرنے کے لیے رجسٹرڈ ممبر منتخب کرنا ضروری ہے۔ خالی فارم صرف PDF ڈاؤنلوڈ کے لیے استعمال کیا جا سکتا ہے۔',
      });
      return false;
    }

    if (activeMember.status === 'Refunded') {
      setStatusMessage({
        type: 'error',
        text: 'اس ممبر کا ریفنڈ پہلے ہی ریکارڈ ہو چکا ہے۔',
      });
      return false;
    }

    const rawAmount = totalCollectedAmount || totalRefundFigure || String(activeMember.paidAmount || 0);
    const numAmt = Number(String(rawAmount).replace(/,/g, '').trim());
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setStatusMessage({ type: 'error', text: 'Baraye mehrbani sahi Refund Amount (> 0) darj karein.' });
      return false;
    }

    if (numAmt > (activeMember.paidAmount || 0)) {
      setStatusMessage({
        type: 'error',
        text: `Refund amount (${formatPKR(numAmt)}) member ki jama shuda raqam (${formatPKR(activeMember.paidAmount || 0)}) se zyada nahi ho sakta.`,
      });
      return false;
    }

    if (activeMember.status === 'Active' && !earlyExitConfirmed) {
      setStatusMessage({
        type: 'error',
        text: 'Active member ka refund save karne ke liye neeche diya gaya Early-Exit Confirmation checkbox lazmi tick karein.',
      });
      return false;
    }

    try {
      setIsSaving(true);
      setStatusMessage(null);

      const voucher = voucherNumber.trim() || `MZA-REF-${Date.now().toString().slice(-4)}`;

      const createdRefund = await recordRefund({
        memberId: activeMember.id,
        memberNumber: memberNumber || activeMember.memberNumber,
        memberName: memberName || activeMember.fullName,
        fatherName: fatherName || activeMember.fatherName,
        cnic: cnic || activeMember.cnic,
        phone: phone || activeMember.mobile,
        groupNumber: groupNumber || '',
        address: address || activeMember.address || '',
        area: area || '',
        refundAmount: numAmt,
        refundAmountInWordsEnglish: amountInWordsEnglish || '',
        refundAmountInWordsUrdu: amountInWordsUrdu || '',
        installmentsDescription: qistDescription || '',
        memberFeedback: memberFeedback || '',
        refundDate: refundDate || getTodayKarachiDate(),
        reason: refundReason || `Refund Voucher #${voucher} - ${qistDescription || 'Official Refund'}`,
        approvedBy: currentUserEmail || 'Admin',
        adminSignature: adminSignature.length > 50 ? 'Signed Digitally' : adminSignature,
        memberSignature: memberSignature.length > 50 ? 'Signed Digitally' : memberSignature,
        notes: `Refund Form #${voucher}. Details: ${qistDescription}. Member Feedback: ${memberFeedback}`,
        refundVoucherNumber: voucher,
      }, currentUserEmail);

      setStatusMessage({ type: 'success', text: 'Refund record kamyabi se database me save ho gaya!' });
      if (onRefundSuccess) {
        onRefundSuccess(createdRefund);
      }
      return true;
    } catch (err: any) {
      console.error('Error saving refund record:', err);
      setStatusMessage({ type: 'error', text: err?.message || 'Record save karne me masla pesh aya.' });
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveAndDownload = async () => {
    const saved = await handleSaveRecord();
    if (!saved) return;
    await handleDownloadPDF();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/50 backdrop-blur-xs overflow-hidden">
      <div className="relative bg-slate-100 rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-300 w-full max-w-5xl my-auto overflow-hidden flex flex-col h-[94vh] max-h-[96vh]">
        
        {/* Top Control Bar aligned with App's Theme */}
        <div className="w-full bg-[#064E3B] text-white px-2.5 sm:px-5 py-2 sm:py-3 flex items-center justify-between gap-2 shrink-0 border-b border-emerald-950 shadow-sm">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={handleClearAll}
              className="w-7 h-7 sm:w-9 sm:h-9 rounded-xl bg-white/10 hover:bg-white/20 text-emerald-200 hover:text-white border border-white/15 flex items-center justify-center font-bold shrink-0 transition-colors cursor-pointer"
              title="Reset / Clear all fields"
            >
              <RotateCcw className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
            </button>
            <img
              src={mzaLogo}
              alt="MZA Umrah Logo"
              className="h-8 sm:h-9 w-auto object-contain shrink-0 drop-shadow-sm"
              draggable={false}
            />
            <div className="min-w-0 flex items-center gap-1.5 sm:gap-2">
              <h2 className="text-xs sm:text-base font-bold text-white tracking-tight truncate">
                فارم واپسی رقم (Refund Voucher)
              </h2>
              <span className="text-[8.5px] sm:text-[10px] uppercase tracking-wider bg-emerald-800/90 border border-emerald-700/60 px-1.5 sm:px-2 py-0.5 rounded-md text-emerald-200 font-semibold shrink-0 hidden xs:inline-block">
                Official
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Autofill Button */}
            <button
              type="button"
              onClick={handleAutofillFromMember}
              className="px-2 sm:px-3 py-1 sm:py-1.5 bg-emerald-800 hover:bg-emerald-700 active:scale-98 text-emerald-100 border border-emerald-700/60 rounded-xl text-[11px] sm:text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
              title="Auto-fill with member details"
            >
              <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-300" />
              <span>Auto-fill</span>
            </button>

            <button
              type="button"
              onClick={handleClearAll}
              className="px-2 sm:px-3 py-1 sm:py-1.5 bg-emerald-900/80 hover:bg-emerald-800 text-emerald-200 hover:text-white rounded-xl text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer border border-emerald-700/60"
              title="Clear all fields"
            >
              Clear
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1 sm:p-1.5 text-emerald-200 hover:text-white hover:bg-emerald-900 rounded-xl transition-colors cursor-pointer"
              title="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Status Notification Banner */}
        {statusMessage && (
          <div
            className={`px-4 sm:px-5 py-2 sm:py-2.5 text-xs font-semibold flex items-center justify-between shrink-0 ${
              statusMessage.type === 'success'
                ? 'bg-emerald-100 text-emerald-900 border-b border-emerald-200'
                : 'bg-rose-100 text-rose-900 border-b border-rose-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {statusMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
              )}
              <span>{statusMessage.text}</span>
            </div>
            <button
              onClick={() => setStatusMessage(null)}
              className="text-xs font-bold underline cursor-pointer ml-2"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Quick Member Picker when opened without pre-selected member */}
        {!member && !existingRefund && members.length > 0 && (
          <div className="bg-white border-b border-slate-200 px-4 py-2 flex flex-wrap items-center gap-2.5 text-xs shrink-0">
            <span className="font-bold text-slate-700 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>Select Registered Member:</span>
            </span>
            <select
              value={selectedMemberId}
              onChange={(e) => {
                const id = e.target.value;
                setSelectedMemberId(id);
                const found = members.find((m) => m.id === id);
                if (found) {
                  fillFormFromMember(found, true);
                  setEarlyExitConfirmed(false);
                  setStatusMessage(null);
                } else {
                  resetAllFields(true);
                }
              }}
              className="px-2.5 py-1 text-xs font-bold border border-emerald-300 rounded-lg bg-emerald-50/50 text-emerald-950 focus:ring-2 focus:ring-emerald-500 max-w-xs"
            >
              <option value="">-- Choose Registered Member --</option>
              {members
                .filter((m) => m.status !== 'Refunded')
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.memberNumber} - {m.fullName} (Paid: {formatPKR(m.paidAmount || 0)})
                  </option>
                ))}
            </select>
          </div>
        )}

        {/* Form Container (Scrollable canvas viewport) */}
        <div className="w-full flex-1 overflow-y-auto overscroll-contain p-2 sm:p-4 md:p-6 bg-slate-100 flex justify-center items-start">
          
          {/* PROFESSIONAL REFUND FORM CARD */}
          <div
            ref={formPrintRef}
            id="pdf-voucher-container"
            className="w-full max-w-[850px] mx-auto bg-white border border-slate-300 rounded-xl sm:rounded-2xl shadow-xl p-3.5 sm:p-5 md:p-6 text-slate-900 leading-normal relative font-sans print:shadow-none print:border-none print:m-0 print:p-6"
            style={{ height: 'auto', overflow: 'visible' }}
          >
            {/* Top Ornamental Header Band */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between border-b-2 border-emerald-800/80 pb-3 sm:pb-4 mb-3 sm:mb-4 gap-3 sm:gap-4">
              {/* Left Brand Identity */}
              <div className="flex items-center gap-3 sm:gap-4 min-w-0 w-full sm:w-auto">
                <img
                  src={mzaLogo}
                  alt="MZA Umrah Committee Logo"
                  className="h-16 sm:h-20 w-auto object-contain shrink-0 drop-shadow-sm"
                  draggable={false}
                />
                <div className="min-w-0">
                  <h1 className="text-sm xs:text-base sm:text-xl md:text-2xl font-black text-[#064E3B] tracking-tight uppercase leading-tight truncate sm:whitespace-normal font-sans">
                    M.Z.A UMRAH COMMITTEE
                  </h1>
                  <p className="text-[10px] sm:text-xs font-bold text-slate-600 leading-tight mt-0.5 truncate sm:whitespace-normal">
                    Under the supervision of M.Z.A Welfare Pakistan
                  </p>
                  <span className="text-[8.5px] sm:text-[10px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200/60 mt-0.5 inline-block">
                    Established in 2019 • Regd. Welfare Trust
                  </span>
                </div>
              </div>

              {/* Right Metadata Block: Receipt No & Refund Date */}
              <div className="w-full sm:w-auto grid grid-cols-1 xs:grid-cols-2 md:grid-cols-1 gap-2 bg-slate-50/90 border border-slate-200 p-2 sm:p-2.5 rounded-xl text-xs shrink-0 shadow-2xs">
                <div className="flex items-center justify-between gap-2 w-full sm:w-auto">
                  <span className="font-bold text-slate-700 text-[11px] sm:text-xs shrink-0 whitespace-nowrap">Voucher #:</span>
                  <input
                    type="text"
                    value={voucherNumber}
                    onChange={(e) => setVoucherNumber(e.target.value)}
                    placeholder="#MZA-REF-0079"
                    dir="ltr"
                    className="w-28 xs:w-30 sm:w-32 px-2 py-1 min-h-[32px] font-mono font-bold text-xs text-rose-700 border border-slate-300 rounded-md bg-white focus:outline-hidden focus:border-emerald-600 text-center leading-[2.7] shadow-2xs"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 w-full sm:w-auto">
                  <span className="font-bold text-slate-700 text-[11px] sm:text-xs shrink-0 whitespace-nowrap">Date:</span>
                  <input
                    type="text"
                    value={refundDate}
                    onChange={(e) => setRefundDate(e.target.value)}
                    placeholder="DD-MMM-YYYY"
                    dir="ltr"
                    className="w-28 xs:w-30 sm:w-32 px-2 py-1 min-h-[32px] font-semibold text-xs text-slate-900 border border-slate-300 rounded-md bg-white focus:outline-hidden focus:border-emerald-600 text-center leading-[2.7] shadow-2xs"
                  />
                </div>
              </div>
            </div>

            {/* Document Title Banner */}
            <div className="text-center my-2.5 sm:my-3 py-1.5 px-3 bg-gradient-to-r from-emerald-900 via-[#064E3B] to-emerald-900 text-white rounded-xl shadow-xs">
              <h2 className="text-base sm:text-lg font-bold font-nastaliq text-amber-300 tracking-wide" dir="rtl">
                فارم واپسی رقم (برائے ممبر)
              </h2>
              <p className="text-[10px] sm:text-[11px] font-semibold text-emerald-100 tracking-widest uppercase mt-0.5">
                Official Committee Refund Voucher & Settlement Accord
              </p>
            </div>

            {/* SECTION 1: کوائف برائے ممبر (Member Bio-Data & Info) */}
            <div className="mt-2.5 sm:mt-3 bg-slate-50/80 border border-slate-200/90 rounded-xl p-3 sm:p-4 overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-200 pb-1.5 mb-2.5">
                <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Section 01 • Member Identification
                </span>
                <span className="text-xs sm:text-sm font-bold font-nastaliq text-[#064E3B]" dir="rtl">
                  ( کوائف برائے ممبر )
                </span>
              </div>

              {/* Grid of Inputs with Urdu Nastaliq & English Subtitle */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-3 sm:gap-x-4.5 sm:gap-y-3.5 text-xs">
                {/* 1. نام ممبر */}
                <div className="w-full">
                  <label className="block text-right font-bold text-slate-800 mb-1 font-nastaliq-tight text-xs" dir="rtl">
                    نام ممبر: <span className="text-[10px] font-sans font-normal text-slate-500">(Member Name)</span>
                  </label>
                  <input
                    type="text"
                    value={memberName}
                    onChange={(e) => {
                      setMemberName(e.target.value);
                      setSalutationName(e.target.value);
                    }}
                    placeholder="ممبر کا مکمل نام..."
                    className="w-full pr-3.5 pl-2.5 py-1.5 min-h-[38px] text-slate-900 font-bold border border-slate-300 rounded-lg bg-white focus:outline-hidden focus:border-emerald-600 text-right font-nastaliq text-[13.5px] shadow-2xs leading-[2.7]"
                    dir="rtl"
                  />
                </div>

                {/* 2. ولدیت */}
                <div className="w-full">
                  <label className="block text-right font-bold text-slate-800 mb-1 font-nastaliq-tight text-xs" dir="rtl">
                    ولد / زوجہ: <span className="text-[10px] font-sans font-normal text-slate-500">(Father / Husband)</span>
                  </label>
                  <input
                    type="text"
                    value={fatherName}
                    onChange={(e) => {
                      setFatherName(e.target.value);
                      setSalutationFather(e.target.value);
                    }}
                    placeholder="والد یا شوہر کا نام..."
                    className="w-full pr-3.5 pl-2.5 py-1.5 min-h-[38px] text-slate-900 font-bold border border-slate-300 rounded-lg bg-white focus:outline-hidden focus:border-emerald-600 text-right font-nastaliq text-[13.5px] shadow-2xs leading-[2.7]"
                    dir="rtl"
                  />
                </div>

                {/* 3. شناختی کارڈ نمبر */}
                <div className="w-full">
                  <label className="block text-right font-bold text-slate-800 mb-1 font-nastaliq-tight text-xs" dir="rtl">
                    شناختی کارڈ نمبر: <span className="text-[10px] font-sans font-normal text-slate-500">(CNIC Number)</span>
                  </label>
                  <input
                    type="text"
                    value={cnic}
                    onChange={(e) => setCnic(e.target.value)}
                    placeholder="42401-XXXXXXX-X"
                    dir="ltr"
                    className="w-full px-2 py-1.5 min-h-[38px] text-slate-900 font-mono font-medium border border-slate-300 rounded-lg bg-white focus:outline-hidden focus:border-emerald-600 text-center text-xs leading-[2.7] shadow-2xs"
                  />
                </div>

                {/* 4. ممبر شپ نمبر */}
                <div className="w-full">
                  <label className="block text-right font-bold text-slate-800 mb-1 font-nastaliq-tight text-xs" dir="rtl">
                    ممبر شپ نمبر: <span className="text-[10px] font-sans font-normal text-slate-500">(Membership #)</span>
                  </label>
                  <input
                    type="text"
                    value={memberNumber}
                    onChange={(e) => setMemberNumber(e.target.value)}
                    placeholder="#FGN-085"
                    dir="ltr"
                    className="w-full px-2 py-1.5 min-h-[38px] text-rose-700 font-bold font-mono border border-slate-300 rounded-lg bg-white focus:outline-hidden focus:border-emerald-600 text-center text-xs leading-[2.7] shadow-2xs"
                  />
                </div>

                {/* 5. گروپ نمبر */}
                <div className="w-full">
                  <label className="block text-right font-bold text-slate-800 mb-1 font-nastaliq-tight text-xs" dir="rtl">
                    گروپ نمبر: <span className="text-[10px] font-sans font-normal text-slate-500">(Group #)</span>
                  </label>
                  <input
                    type="text"
                    value={groupNumber}
                    onChange={(e) => setGroupNumber(e.target.value)}
                    placeholder="#FGN-078"
                    dir="ltr"
                    className="w-full px-2 py-1.5 min-h-[38px] text-slate-800 font-bold font-mono border border-slate-300 rounded-lg bg-white focus:outline-hidden focus:border-emerald-600 text-center text-xs leading-[2.7] shadow-2xs"
                  />
                </div>

                {/* 6. فون نمبر */}
                <div className="w-full">
                  <label className="block text-right font-bold text-slate-800 mb-1 font-nastaliq-tight text-xs" dir="rtl">
                    فون نمبر: <span className="text-[10px] font-sans font-normal text-slate-500">(Contact / Mobile)</span>
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0300XXXXXXX"
                    dir="ltr"
                    className="w-full px-2 py-1.5 min-h-[38px] text-slate-900 font-mono font-medium border border-slate-300 rounded-lg bg-white focus:outline-hidden focus:border-emerald-600 text-center text-xs leading-[2.7] shadow-2xs"
                  />
                </div>

                {/* 7. رہائشی پتہ */}
                <div className="col-span-1 sm:col-span-2 w-full">
                  <label className="block text-right font-bold text-slate-800 mb-1 font-nastaliq-tight text-xs" dir="rtl">
                    مکان نمبر و رہائشی پتہ: <span className="text-[10px] font-sans font-normal text-slate-500">(Residential Address)</span>
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="مکان نمبر، بلاک، گلی، کالونی، شہر..."
                    className="w-full pr-3.5 pl-2.5 py-1.5 min-h-[38px] text-slate-900 font-medium border border-slate-300 rounded-lg bg-white focus:outline-hidden focus:border-emerald-600 text-right font-nastaliq text-[13.5px] shadow-2xs leading-[2.7]"
                    dir="rtl"
                  />
                </div>

                {/* 8. علاقہ */}
                <div className="col-span-1 w-full">
                  <label className="block text-right font-bold text-slate-800 mb-1 font-nastaliq-tight text-xs" dir="rtl">
                    علاقہ / تحصیل: <span className="text-[10px] font-sans font-normal text-slate-500">(Area / Town)</span>
                  </label>
                  <input
                    type="text"
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    placeholder="علاقہ مثلاً گلشن بہار، اورنگی..."
                    className="w-full pr-3.5 pl-2.5 py-1.5 min-h-[38px] text-slate-900 font-medium border border-slate-300 rounded-lg bg-white focus:outline-hidden focus:border-emerald-600 text-right font-nastaliq text-[13.5px] shadow-2xs leading-[2.7]"
                    dir="rtl"
                  />
                </div>
              </div>
            </div>

            {/* SECTION 2: مالیاتی تفصیلات و تصدیق واپسی (Financials & Settlement) */}
            <div className="mt-2.5 sm:mt-3 border border-emerald-900/20 bg-emerald-50/40 rounded-xl p-2.5 sm:p-3 space-y-2">
              <div className="flex items-center justify-between border-b border-emerald-900/15 pb-1">
                <span className="text-[10px] sm:text-[11px] font-bold text-emerald-900 uppercase tracking-wider">
                  Section 02 • Financial Details & Settlement
                </span>
                <span className="text-xs sm:text-sm font-bold font-nastaliq text-[#064E3B]" dir="rtl">
                  ( مالیاتی تفصیلات و تصدیق رقم )
                </span>
              </div>

              {/* Salutation Box */}
              <div className="flex flex-wrap items-center justify-start gap-1.5 sm:gap-2 text-xs font-nastaliq text-slate-900 leading-normal" dir="rtl">
                <span className="font-bold text-[#064E3B]">محترم جناب:</span>
                <input
                  type="text"
                  value={salutationName}
                  onChange={(e) => setSalutationName(e.target.value)}
                  placeholder="نام محترم..."
                  dir="rtl"
                  className="pr-3.5 pl-2 py-1 min-h-[34px] border-b-2 border-emerald-800 font-bold text-rose-700 bg-white/90 rounded-md focus:outline-hidden min-w-[110px] sm:min-w-[140px] flex-1 sm:flex-initial text-right font-nastaliq text-[13px] leading-[2.7]"
                />
                <span className="font-bold text-[#064E3B]">ولد:</span>
                <input
                  type="text"
                  value={salutationFather}
                  onChange={(e) => setSalutationFather(e.target.value)}
                  placeholder="والد کا نام..."
                  dir="rtl"
                  className="pr-3.5 pl-2 py-1 min-h-[34px] border-b-2 border-emerald-800 font-bold text-rose-700 bg-white/90 rounded-md focus:outline-hidden min-w-[110px] sm:min-w-[140px] flex-1 sm:flex-initial text-right font-nastaliq text-[13px] leading-[2.7]"
                />
                <span className="font-bold text-[#064E3B]">صاحب —</span>
                <span className="font-bold text-emerald-900 text-xs sm:text-[13px] text-right">السلام علیکم ورحمۃ اللہ وبرکاتہ</span>
              </div>

              {/* Amount Statement in Figures & Words */}
              <div className="bg-white p-2.5 sm:p-3 rounded-xl border border-emerald-200/80 shadow-xs space-y-2.5" dir="rtl">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-xs font-nastaliq text-slate-900">
                  <span className="font-bold text-[#064E3B]">آپ کی عمرہ کمیٹی میں جمع ہونے والی کل رقم:</span>
                  <div className="flex items-center gap-1.5" dir="ltr">
                    <span className="font-bold text-slate-700 text-xs">PKR</span>
                    <input
                      type="text"
                      value={totalCollectedAmount}
                      onChange={(e) => handleAmountChange(e.target.value)}
                      placeholder="120,000"
                      className="w-28 sm:w-32 px-2 py-1 min-h-[34px] font-mono font-black text-slate-950 border-2 border-emerald-700 rounded-lg text-center focus:outline-hidden bg-emerald-50/50 text-xs leading-[2.7]"
                    />
                  </div>
                </div>

                {/* Amount in English and Urdu Words */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 text-xs" dir="ltr">
                  <div className="w-full">
                    <label className="block text-slate-600 font-semibold mb-1 text-[10px] sm:text-[11px]">
                      Amount in Words (English):
                    </label>
                    <input
                      type="text"
                      value={amountInWordsEnglish}
                      onChange={(e) => setAmountInWordsEnglish(e.target.value)}
                      placeholder="One Hundred Twenty Thousand Rupees Only"
                      className="w-full px-2.5 py-1.5 min-h-[38px] font-medium border border-slate-300 rounded-lg bg-slate-50 focus:outline-hidden focus:border-emerald-600 text-xs text-rose-700 font-semibold leading-[2.7] shadow-2xs"
                    />
                  </div>
                  <div dir="rtl" className="w-full">
                    <label className="block text-right text-slate-700 font-bold mb-1 font-nastaliq-tight text-xs">
                      رقم بلحاظ الفاظ:
                    </label>
                    <input
                      type="text"
                      value={amountInWordsUrdu}
                      onChange={(e) => setAmountInWordsUrdu(e.target.value)}
                      placeholder="ایک لاکھ بیس ہزار"
                      dir="rtl"
                      className="w-full pr-3.5 pl-2.5 py-1.5 min-h-[38px] font-bold font-nastaliq border border-slate-300 rounded-lg bg-slate-50 focus:outline-hidden focus:border-emerald-600 text-[13.5px] text-rose-700 text-right shadow-2xs leading-[2.7]"
                    />
                  </div>
                </div>

                {/* Confirmation Inquiry & Member Acceptance */}
                <div className="pt-2 border-t border-slate-200 font-nastaliq text-slate-800 space-y-2.5">
                  <p className="text-[13px] sm:text-[14px] font-nastaliq leading-[2.3] tracking-wide text-slate-800 text-justify sm:text-right py-1">
                    عمرہ کمیٹی کی انتظامیہ نے آپ کی امانت کی رقم آپ کو واپس کر دی ہے۔ کیا آپ مطمئن ہیں اور اس رقم کی واپسی کی تصدیق کرتے ہیں؟
                  </p>
                  <div className="flex flex-wrap items-center justify-start gap-2 sm:gap-3 font-nastaliq text-slate-900 bg-emerald-50/70 p-2.5 sm:p-3 rounded-xl border border-emerald-200 text-xs sm:text-[13px] leading-relaxed">
                    <span className="font-bold text-[#064E3B] shrink-0">جی ہاں! میں نے</span>
                    <input
                      type="text"
                      value={receivedFigure}
                      onChange={(e) => handleReceivedFigureChange(e.target.value)}
                      placeholder="120,000"
                      dir="ltr"
                      className="w-24 sm:w-28 px-1.5 py-1 min-h-[34px] font-mono font-bold text-center border border-emerald-700 rounded-md bg-white focus:outline-hidden text-xs leading-[2.7] shadow-2xs"
                    />
                    <input
                      type="text"
                      value={receivedWords}
                      onChange={(e) => setReceivedWords(e.target.value)}
                      placeholder="ایک لاکھ بیس ہزار"
                      dir="rtl"
                      className="flex-1 min-w-[130px] sm:min-w-[180px] pr-3.5 pl-2.5 py-1.5 min-h-[38px] border border-slate-300 rounded-md bg-white text-rose-700 font-bold focus:outline-hidden text-right font-nastaliq text-[13.5px] leading-[2.7] shadow-2xs"
                    />
                    <span className="font-bold text-[#064E3B] shrink-0">انتظامیہ عمرہ کمیٹی سے وصول کر لی ہے۔</span>
                  </div>
                </div>
              </div>

              {/* Refund Description / Qist Details */}
              <div className="my-1.5 sm:my-2 bg-white p-2.5 sm:p-3 rounded-xl border-2 border-emerald-600/30 shadow-xs space-y-1.5" dir="rtl">
                <div className="flex items-center justify-between">
                  <label className="block text-right font-bold text-[#064E3B] font-nastaliq text-xs">
                    تفصیل برائے ریفنڈ / کونسی قسط ہے:
                  </label>
                  <span className="text-[10px] font-sans font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md" dir="ltr">
                    (Refund Purpose / Installment Detail)
                  </span>
                </div>
                <textarea
                  rows={1}
                  value={qistDescription}
                  onChange={(e) => setQistDescription(e.target.value)}
                  placeholder="مثلاً: قسط نمبر 1 تا 12، یا مکمل کمیٹی رقم برائے ریفنڈ / کینسلیشن..."
                  dir="rtl"
                  className="w-full pr-3.5 pl-2.5 py-1.5 text-slate-900 font-semibold border border-slate-300 rounded-lg focus:outline-hidden focus:border-emerald-600 focus:ring-1 focus:ring-emerald-500 text-right font-nastaliq min-h-[46px] resize-y text-[13px] leading-[2.7]"
                />
              </div>
            </div>

            {/* SECTION 3: WADAH & UNDERTAKING TEXT IN NASTALIQ URDU */}
            <div className="mt-2.5 sm:mt-3 bg-amber-50/50 border border-amber-300/80 rounded-xl p-2.5 sm:p-3 space-y-2" dir="rtl">
              <div className="flex items-center justify-between border-b border-amber-200/80 pb-1">
                <span className="text-[10px] sm:text-[11px] font-bold text-amber-900 uppercase tracking-wider font-sans" dir="ltr">
                  Section 03 • Committee Undertaking & Member Feedback
                </span>
              </div>

              {/* Alhamdulillah Callout on the Right */}
              <div className="text-right pt-0.5" dir="rtl">
                <span className="text-xs sm:text-sm font-bold font-nastaliq text-amber-950 inline-block text-right">
                  الحمد للہ!
                </span>
              </div>

              {/* The Wadah statement in authentic Nastaliq Urdu */}
              <p className="font-nastaliq text-[12.5px] sm:text-[13.5px] text-slate-900 leading-[2.3] tracking-wide text-justify py-0.5">
                عمرہ کمیٹی نے معزز زائرین کی امانت شدہ رقوم واپس کر دی ہیں، اور کمیٹی نے اپنی ذمہ داریوں کو بحسن و خوبی انجام دیا ہے اور زائرین کے اعتماد کو برقرار رکھا ہے۔ اس طرح کی مثبت کارروائیاں یقیناً زائرین کے لیے اطمینان اور سکون کا باعث بنتی ہیں۔ کیا آپ انتظامیہ سے مطمئن ہیں؟
              </p>

              {/* Member Feedback Field */}
              <div className="pt-0.5">
                <label className="block text-right font-bold text-slate-800 mb-1 font-nastaliq text-xs">
                  برائے مہربانی اپنی رائے / اطمینان تحریر فرمائیں:
                </label>
                <input
                  type="text"
                  value={memberFeedback}
                  onChange={(e) => setMemberFeedback(e.target.value)}
                  placeholder="اپنی رائے یا تاثرات تحریر فرمائیں..."
                  dir="rtl"
                  className="w-full pr-3.5 pl-2.5 py-1.5 min-h-[38px] text-slate-900 border border-amber-300 rounded-lg bg-white focus:outline-hidden focus:border-emerald-600 text-right font-nastaliq text-[13.5px] leading-[2.7] shadow-2xs"
                />
              </div>

              {/* Notice Note in Alert Red / Gold */}
              <div className="p-1.5 sm:p-2 bg-red-50 border border-red-200 rounded-lg text-[10.5px] sm:text-[11px] font-nastaliq text-red-700 leading-tight">
                <span className="font-bold text-red-800 text-xs">نوٹ: </span>
                <span>
                  براہ کرم اس ریفنڈ فارم کو بغور پڑھ کر اس پر اپنے دستخط کریں اور اس کی فوٹو کاپی عمرہ کمیٹی کی انتظامیہ کو واپس ارسال فرمائیں۔ شکریہ!
                </span>
              </div>
            </div>

            {/* SECTION 4: SIGNATURES & OFFICIAL STAMP */}
            <div className="mt-2.5 sm:mt-3 pt-1 relative">
              {/* Official Seal / Stamp */}
              <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none opacity-80 z-10 flex flex-col items-center justify-center">
                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full border-2 border-dashed border-[#064E3B] bg-emerald-50/30 flex flex-col items-center justify-center text-center p-1.5 rotate-[-10deg]">
                  <span className="text-[6.5px] sm:text-[7.5px] font-black tracking-widest text-[#064E3B] uppercase">
                    M.Z.A UMRAH COMMITTEE
                  </span>
                  <div className="border-y border-[#064E3B] py-0.5 my-0.5 px-2 bg-white/70">
                    <span className="text-[9px] sm:text-[10px] font-black tracking-wider text-rose-700 uppercase whitespace-nowrap">
                      REFUND VERIFIED
                    </span>
                  </div>
                  <span className="text-[5.5px] sm:text-[6.5px] font-bold text-[#064E3B] uppercase">
                    ESTD. 2019 • TRUST
                  </span>
                </div>
              </div>

              {/* Signatures Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-8 items-end relative z-20">
                {/* Admin Signature */}
                <div className="text-center space-y-1">
                  <div className="h-10 sm:h-12 flex items-end justify-center pb-0.5">
                    {adminSignature ? (
                      adminSignature.startsWith('data:image') ? (
                        <img src={adminSignature} alt="Admin Sign" className="max-h-10 sm:max-h-12 max-w-full object-contain" />
                      ) : (
                        <span className="font-serif italic font-bold text-emerald-950 text-xs sm:text-sm border-b-2 border-emerald-900 px-2.5 py-0.5 bg-emerald-50/50 rounded-md">
                          {adminSignature}
                        </span>
                      )
                    ) : (
                      <div className="w-full border-b border-slate-400 h-5 sm:h-6"></div>
                    )}
                  </div>
                  <div className="border-t-2 border-slate-800 pt-0.5 flex items-center justify-between text-xs font-bold text-slate-800">
                    <span className="font-nastaliq text-xs">دستخط انتظامیہ:</span>
                    <button
                      type="button"
                      onClick={() => setActiveSignTarget('admin')}
                      className="text-[9px] text-emerald-700 hover:text-emerald-900 underline flex items-center gap-1 cursor-pointer no-print font-sans"
                    >
                      <PenTool className="w-2.5 h-2.5" />
                      <span>Sign Karein</span>
                    </button>
                  </div>
                  <div className="text-[10px] sm:text-[11px] flex items-center justify-start gap-1.5 mt-3.5 sm:mt-4 pt-1 text-slate-600">
                    <span className="font-semibold whitespace-nowrap">Issue Date:</span>
                    <input
                      type="text"
                      value={issueDate}
                      onChange={(e) => setIssueDate(e.target.value)}
                      placeholder="DD-MMM-YYYY"
                      className="w-24 sm:w-28 px-2 py-1 min-h-[30px] text-[10px] sm:text-[11px] font-mono border border-slate-300 rounded-md bg-white focus:outline-hidden text-center leading-[2.7] shadow-2xs"
                    />
                  </div>
                </div>

                {/* Member Signature */}
                <div className="text-center space-y-1" dir="rtl">
                  <div className="h-10 sm:h-12 flex items-end justify-center pb-0.5">
                    {memberSignature ? (
                      memberSignature.startsWith('data:image') ? (
                        <img src={memberSignature} alt="Member Sign" className="max-h-10 sm:max-h-12 max-w-full object-contain" />
                      ) : (
                        <span className="font-serif italic font-bold text-emerald-950 text-xs sm:text-sm border-b-2 border-emerald-900 px-2.5 py-0.5 bg-emerald-50/50 rounded-md">
                          {memberSignature}
                        </span>
                      )
                    ) : (
                      <div className="w-full border-b border-slate-400 h-5 sm:h-6"></div>
                    )}
                  </div>
                  <div className="border-t-2 border-slate-800 pt-0.5 flex items-center justify-between text-xs font-bold text-slate-800">
                    <span className="font-nastaliq text-xs">دستخط ممبر (Member Sign):</span>
                    <button
                      type="button"
                      onClick={() => setActiveSignTarget('member')}
                      className="text-[9px] text-emerald-700 hover:text-emerald-900 underline flex items-center gap-1 cursor-pointer no-print font-sans"
                    >
                      <PenTool className="w-2.5 h-2.5" />
                      <span>Sign Karein</span>
                    </button>
                  </div>
                  <p className="text-[8.5px] sm:text-[9.5px] text-slate-500 text-right mt-3.5 sm:mt-4 pt-1 font-sans">
                    Physical pen or digital signature verification
                  </p>
                </div>
              </div>
            </div>

            {/* SECTION 5: خلاصہ کمیٹی و دفتری رابطہ (Footer Summary) */}
            <div className="mt-2.5 sm:mt-3 pt-2 border-t-2 border-slate-200 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                {/* Left: Contact Info */}
                <div className="space-y-0.5 text-slate-700 bg-slate-50 p-2 sm:p-2.5 rounded-xl border border-slate-200/80">
                  <p className="font-bold text-[#064E3B] flex items-center gap-1.5 text-xs">
                    <BadgeCheck className="w-3.5 h-3.5 text-emerald-700" />
                    <span>M.Z.A Umrah Committee Welfare Pakistan</span>
                  </p>
                  <p className="text-slate-600 flex items-center gap-1 pt-0.5 text-[10.5px]">
                    <span className="font-semibold text-slate-700">Official Portal:</span>
                    <a
                      href="https://mz-umrah.vercel.app/"
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-700 font-mono font-medium hover:underline"
                    >
                      https://mz-umrah.vercel.app/
                    </a>
                  </p>
                  <p className="text-slate-600 text-[10.5px]">
                    <span className="font-semibold text-slate-700">Helpline:</span>{' '}
                    <span className="font-mono">0321-8924033</span> •{' '}
                    <span className="font-semibold text-slate-700">WhatsApp:</span>{' '}
                    <span className="font-mono">0333-2179341</span>
                  </p>
                </div>

                {/* Right: Registration & Ledger Summary */}
                <div className="space-y-0.5 text-[10.5px] sm:text-xs bg-slate-50 p-2 sm:p-2.5 rounded-xl border border-slate-200/80">
                  <div className="flex justify-between items-center py-0.5 border-b border-slate-200">
                    <span className="font-medium text-slate-600">Registration Date:</span>
                    <input
                      type="text"
                      value={registrationDate}
                      onChange={(e) => setRegistrationDate(e.target.value)}
                      placeholder="2026-10-01"
                      className="w-24 sm:w-28 text-right font-mono text-emerald-900 font-bold border-b border-slate-300 bg-transparent focus:outline-hidden leading-[2.7]"
                    />
                  </div>
                  <div className="flex justify-between items-center py-0.5 border-b border-slate-200">
                    <span className="font-medium text-slate-600">Committee Plan:</span>
                    <input
                      type="text"
                      value={committeePeriod}
                      onChange={(e) => setCommitteePeriod(e.target.value)}
                      placeholder="24 Months / 36 Months"
                      className="w-24 sm:w-28 text-right font-semibold border-b border-slate-300 bg-transparent focus:outline-hidden leading-[2.7]"
                    />
                  </div>
                  <div className="flex justify-between items-center py-0.5 border-b border-slate-200">
                    <span className="font-medium text-slate-600">Monthly Installment:</span>
                    <input
                      type="text"
                      value={monthlyInstallment}
                      onChange={(e) => setMonthlyInstallment(e.target.value)}
                      placeholder="Rs. 5,000"
                      className="w-24 sm:w-28 text-right font-semibold border-b border-slate-300 bg-transparent focus:outline-hidden leading-[2.7]"
                    />
                  </div>
                  <div className="flex justify-between items-center py-0.5 border-b border-slate-200">
                    <span className="font-bold text-slate-800">Total Received:</span>
                    <input
                      type="text"
                      value={totalReceivedFigure}
                      onChange={(e) => setTotalReceivedFigure(e.target.value)}
                      placeholder="120,000"
                      className="w-24 sm:w-28 text-right font-mono font-black text-slate-900 border-b border-slate-300 bg-transparent focus:outline-hidden leading-[2.7]"
                    />
                  </div>
                  <div className="flex justify-between items-center py-0.5">
                    <span className="font-bold text-rose-700">Total Refunded:</span>
                    <input
                      type="text"
                      value={totalRefundFigure}
                      onChange={(e) => setTotalRefundFigure(e.target.value)}
                      placeholder="120,000"
                      className="w-24 sm:w-28 text-right font-mono font-black text-rose-700 border-b border-slate-300 bg-transparent focus:outline-hidden leading-[2.7]"
                    />
                  </div>
                </div>
              </div>

              {/* Head Office Address Box */}
              <div className="mt-2 p-1.5 sm:p-2 bg-slate-100 rounded-xl border border-slate-200/90 text-slate-700 flex items-start gap-2">
                <MapPin className="w-3.5 h-3.5 text-emerald-800 shrink-0 mt-0.5" />
                <p className="text-[10px] sm:text-[10.5px] leading-snug">
                  <strong className="text-slate-900">Main Head Office:</strong> House No. 37, 1st Floor, Tekri Colony, Bath Island, Block 7, near Teen Talwar, Clifton, Karachi, Pakistan.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Early-Exit Confirmation for Active Members */}
        {activeMember && activeMember.status === 'Active' && !existingRefund && (
          <div className="w-full bg-amber-50 border-t border-amber-300 px-3 sm:px-5 py-2.5 flex items-center justify-between gap-3 shrink-0" dir="rtl">
            <label className="flex items-center gap-2.5 cursor-pointer select-none text-xs font-bold text-amber-950">
              <input
                type="checkbox"
                checked={earlyExitConfirmed}
                onChange={(e) => setEarlyExitConfirmed(e.target.checked)}
                className="w-4 h-4 text-rose-600 border-amber-400 rounded focus:ring-rose-500 cursor-pointer shrink-0"
              />
              <span>
                قبل از وقت اخراج کی تصدیق: یہ ممبر اس وقت <strong className="text-emerald-800">Active</strong> ہے (جمع شدہ رقم: {formatPKR(activeMember.paidAmount)})۔ ریفنڈ محفوظ کرنے سے ممبرشپ مستقل طور پر <strong>Refunded</strong> ہو جائے گی۔{' '}
                <bdi dir="ltr" className="font-sans text-[11px] font-semibold text-amber-900">
                  (Early-exit confirmation required for Active member)
                </bdi>
              </span>
            </label>
          </div>
        )}

        {/* Modal Bottom Action Footer */}
        <div className="w-full bg-slate-50 p-3 sm:p-4 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2.5 sm:gap-3 shrink-0 shadow-xs">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200/80 rounded-xl transition-colors cursor-pointer text-center"
          >
            Close
          </button>

          <button
            type="button"
            disabled={isDownloadingPdf}
            onClick={handleDownloadPDF}
            className="px-4 sm:px-5 py-2 text-xs font-bold text-emerald-950 bg-emerald-100 hover:bg-emerald-200 border border-emerald-300 rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isDownloadingPdf ? 'Generating...' : 'Download PDF'}</span>
          </button>

          {!existingRefund && (
            <button
              type="button"
              disabled={isSaving || isDownloadingPdf}
              onClick={handleSaveAndDownload}
              className="px-4 sm:px-5 py-2 text-xs font-bold text-white bg-[#064E3B] hover:bg-emerald-800 rounded-xl flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4 text-amber-300" />
              <span>Save Record & Download PDF</span>
            </button>
          )}
        </div>
      </div>

      {/* Signature Pad Popup */}
      {activeSignTarget && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-5 max-w-sm w-full space-y-4 shadow-2xl border border-slate-300">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <div className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <PenTool className="w-4 h-4 text-emerald-700" />
                <span>
                  {activeSignTarget === 'admin' ? 'دستخط برائے انتظامیہ (Admin Sign)' : 'دستخط برائے ممبر (Member Sign)'}
                </span>
              </div>
              <button
                onClick={() => setActiveSignTarget(null)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-slate-500">
              Screen par mouse ya finger se dastakhat karein, ya text sign karein.
            </p>

            <div className="border-2 border-dashed border-emerald-300 rounded-xl overflow-hidden bg-slate-50 relative">
              <canvas
                ref={canvasRef}
                width={340}
                height={150}
                onMouseDown={startDrawing}
                onMouseMove={draw}
                onMouseUp={stopDrawing}
                onMouseLeave={stopDrawing}
                onTouchStart={startDrawing}
                onTouchMove={draw}
                onTouchEnd={stopDrawing}
                className="w-full h-36 cursor-crosshair touch-none"
              />
              <span className="absolute bottom-1 right-2 text-[10px] text-slate-400 pointer-events-none">
                Sign inside the box
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={clearCanvas}
                className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-lg flex items-center gap-1 cursor-pointer font-semibold"
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (activeSignTarget === 'admin') {
                      setAdminSignature('Abdul Shakoor Madni (Admin)');
                    } else {
                      setMemberSignature(memberName || 'Member Sign');
                    }
                    setActiveSignTarget(null);
                  }}
                  className="px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer font-semibold"
                >
                  Text Sign
                </button>
                <button
                  type="button"
                  onClick={saveCanvasSignature}
                  className="px-4 py-1.5 text-xs bg-[#064E3B] hover:bg-emerald-800 text-white font-bold rounded-lg cursor-pointer"
                >
                  Save Signature
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
