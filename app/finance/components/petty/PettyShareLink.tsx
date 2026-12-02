'use client';

import { useEffect, useState } from 'react';
import type { PettyClaim } from '@/app/finance/types-petty';
import { pettyApprovalLink, pettyApprovalMessage, pettyShareStep } from '@/lib/finance/petty-share-link';
import { fetchJson } from '../../api';
import type { SuggestedApprover } from '../../types';
import { ShareLinkPanel } from '../ShareApprovalLink';

type ClaimApprovers = { step: 'head' | 'holder' | null; required_level: number | null; approvers: SuggestedApprover[] };

/** ผู้เปิดใบส่งลิงก์ขออนุมัติทาง LINE แบบ Advance — รอหัวหน้า ลิงก์ไปหน้าหัวหน้า · รอเจ้าของเงินสด ลิงก์ไปหน้าอนุมัติจ่าย */
export function PettyShareLink({ claim, typeName }: { claim: PettyClaim; typeName: string }) {
  const step = pettyShareStep(claim.status);
  const [data, setData] = useState<ClaimApprovers | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [origin, setOrigin] = useState('');
  const formId = claim.form_id;

  useEffect(() => { setOrigin(window.location.origin); }, []);
  useEffect(() => {
    if (!step) return;
    let cancelled = false;
    setLoading(true);
    fetchJson<ClaimApprovers>(`/api/finance/petty/claims/${encodeURIComponent(formId)}/approvers`)
      .then(d => { if (!cancelled) { setData(d); setError(false); } })
      .catch(() => { if (!cancelled) setError(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [formId, step]);

  if (!step) return null;
  const link = origin ? pettyApprovalLink(origin, formId, step) : '';
  const stepText = step === 'head'
    ? `รอหัวหน้าของผู้ขอเบิกอนุมัติ${data?.required_level ? ` — ระดับ ${data.required_level} ขึ้นไป` : ''}`
    : 'รอเจ้าของเงินสดอนุมัติจ่าย';
  return (
    <ShareLinkPanel loading={loading} error={error} stepText={stepText} approvers={data?.approvers ?? null}
      link={link} message={link ? pettyApprovalMessage(claim, typeName, step, link) : ''}
      errorText={step === 'head' ? 'ยังดึงรายชื่อหัวหน้าไม่ได้ ส่งลิงก์ให้หัวหน้าตามสายงานได้เลย' : 'ยังดึงชื่อเจ้าของเงินสดไม่ได้ ส่งลิงก์ให้เจ้าของวงเงินได้เลย'}
      emptyText="ไม่พบผู้อนุมัติที่เหมาะสม กรุณาติดต่อฝ่ายการเงิน" />
  );
}
