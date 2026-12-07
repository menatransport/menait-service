import type { PettyClaim } from '@/app/finance/types-petty';
import { headerItemRows } from '@/lib/finance/petty-header-items';
import { formatDate } from '@/lib/finance/status';

const money = (n: number) => n.toLocaleString('th-TH', { minimumFractionDigits: 2 });
const TH = 'px-3 py-2.5 text-left text-xs font-medium text-ink-500 whitespace-nowrap';
const CELL = 'sm:table-cell sm:px-3 sm:py-2 sm:align-top';
const MOBILE_LABEL = 'mb-1 block text-[11px] font-medium text-ink-500 sm:hidden';

/** ตารางรายการของค่าทางด่วน / ค่าเดินทาง (กรอกหัวใบ) — หน้าตาเดียวกับ ItemGrid readOnly ของค่าใช้จ่ายทั่วไป */
export function HeaderItemTable({ claim }: { claim: PettyClaim }) {
  const rows = headerItemRows(claim);
  const toll = claim.expense_type === 'TOLL';
  const total = rows.reduce((s, r) => s + r.amount, 0);
  const dash = <span className="text-ink-300">-</span>;
  return (
    <div className="sm:overflow-x-auto sm:rounded-xl sm:border sm:border-[#edf1f7]">
      <table className="block w-full text-sm sm:table">
        <thead className="hidden border-b border-[#edf1f7] bg-[#f7f9fc] sm:table-header-group">
          <tr>
            <th className={`${TH} w-10`}>#</th>
            <th className={TH}>{toll ? 'วันที่ใช้ทาง' : 'วันที่เดินทาง'}</th>
            <th className={TH}>{toll ? 'เลขที่ใบเสร็จ' : 'Trip Code'}</th>
            <th className={TH}>รายการ</th>
            <th className={TH}>รถ</th>
            <th className={TH}>{toll ? 'พจส./พจร.' : 'ผู้เดินทาง'}</th>
            <th className={`${TH} text-right`}>รวม</th>
          </tr>
        </thead>
        <tbody className="block space-y-2 sm:table-row-group sm:space-y-0">
          {rows.map(r => (
            <tr key={r.line}
              className="grid grid-cols-2 gap-x-3 gap-y-2.5 rounded-xl border border-[#edf1f7] p-3 sm:table-row sm:rounded-none sm:border-0 sm:border-b sm:border-[#f3f6fa] sm:p-0 sm:last:border-b-0">
              <td className={`col-span-2 text-xs text-ink-500 sm:text-sm sm:text-ink-300 ${CELL}`}><span className="sm:hidden">รายการที่ </span>{r.line}</td>
              <td className={`col-span-1 whitespace-nowrap tabular-nums text-ink-900 ${CELL}`}>
                <span className={MOBILE_LABEL}>วันที่</span>{r.date ? formatDate(r.date) : dash}
              </td>
              <td className={`col-span-1 break-all text-ink-900 ${CELL}`}>
                <span className={MOBILE_LABEL}>{toll ? 'เลขที่ใบเสร็จ' : 'Trip Code'}</span>{r.ref ?? dash}
              </td>
              <td className={`col-span-2 min-w-56 text-ink-900 ${CELL}`}>
                <span className={MOBILE_LABEL}>รายการ</span>
                <p className="leading-snug">{r.title}</p>
                {r.note && <p className="mt-0.5 text-xs leading-snug text-ink-500">เหตุที่ใช้: {r.note}</p>}
              </td>
              <td className={`col-span-1 whitespace-nowrap text-ink-900 ${CELL}`}><span className={MOBILE_LABEL}>รถ</span>{r.truck ?? dash}</td>
              <td className={`col-span-1 text-ink-900 ${CELL}`}><span className={MOBILE_LABEL}>{toll ? 'พจส./พจร.' : 'ผู้เดินทาง'}</span>{r.person ?? dash}</td>
              <td className={`col-span-2 flex items-center justify-between border-t border-[#f3f6fa] pt-2 tabular-nums text-ink-900 sm:border-0 sm:pt-2 sm:text-right ${CELL}`}>
                <span className="text-xs text-ink-500 sm:hidden">รวม</span>
                <span className="font-semibold sm:font-normal">{money(r.amount)}</span>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot className="block border-t border-[#edf1f7] sm:table-footer-group">
          <tr className="flex items-center justify-between px-1 pt-3 font-semibold text-ink-900 sm:table-row sm:p-0">
            <td colSpan={6} className="text-ink-700 sm:table-cell sm:px-3 sm:py-2.5 sm:text-right">รวม {rows.length} รายการ</td>
            <td className="tabular-nums sm:table-cell sm:px-3 sm:py-2.5 sm:text-right">{money(total)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
