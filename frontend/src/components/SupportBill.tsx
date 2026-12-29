import { useEffect, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { errorText, saveQr } from '../lib/brain';
import { onNativePhone, onPhone } from '../lib/phone';
import { tr } from '../lib/ui';
import type { Bill } from '../lib/supportStats';

// Tips: UPI in India, USDT (ERC-20) everywhere else. No link that opens a UPI app: PhonePe declines payments to a person that start from one.
const UPI = 'openultron@ybl';
const USDT = '0x0FCC9898c5b9a3AC2961a05bAcd983405F3Bc584';
export const WAYS = {
  upi: { sign: '₹', tips: ['51', '201', '501', '1,001'], cups: ['a chai', 'चाय', 'a coffee', 'কফি', 'चहा', 'காபி', 'ચા', 'టీ'], id: UPI, idName: 'UPI ID', other: 'Outside India? Tip with crypto', qr: '/support/upi.png', alt: 'UPI QR code' },
  usdt: { sign: '$', tips: ['5', '10', '25', '50'], cups: ['a coffee', 'un café', 'ein Kaffee', 'コーヒー', 'un caffè', '커피', 'кофе', '咖啡', 'قهوة'], id: USDT, idName: 'address', other: 'In India? Tip with UPI', qr: '/support/usdt-erc20.png', alt: 'QR code for the USDT (ERC-20) address' },
};
const FOR = ['', 'a lunch', 'a dinner', 'a big help'];
// The smallest tip is one cup, in the words of the people who see it (cups above).
const inIndia = () => /^Asia\/(Kolkata|Calcutta)$/.test(Intl.DateTimeFormat().resolvedOptions().timeZone);

/** Your month with Ultron as a receipt that adds up to zero, and a tip if you like. */
export function SupportBill({ bill, title = 'Your bill is zero. It always will be.', onClose, foot, children }: { bill: Bill; title?: string; onClose: () => void; foot?: ReactNode; children: ReactNode }) {
  const [by, setBy] = useState<keyof typeof WAYS>(() => (inIndia() ? 'upi' : 'usdt'));
  const [pick, setPick] = useState(-1); // no amount is chosen for you
  const [said, setSaid] = useState('');
  const way = WAYS[by];
  const [cup, setCup] = useState(0);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion:reduce)').matches) return;
    const id = window.setInterval(() => setCup((c) => c + 1), 1600);
    return () => clearInterval(id);
  }, []);
  const tip = way.tips[pick] ? way.sign + way.tips[pick] : ''; // '' = any amount
  const type = tip ? tr('type {tip}', { tip }) : tr('type any amount: every tip helps');
  const row = ([name, n]: [string, string]) => (
    <div key={name}>
      <dt>{tr(name)}</dt>
      <dd>{n}</dd>
    </div>
  );
  return (
    <div className="jv-scrim jv-tour-scrim" onClick={onClose}>
      <section className={`jv-panel jv-bill ${foot ? 'jv-bill-footed' : ''}`} role="dialog" aria-modal="true" aria-label={tr('Support Ultron')} onClick={(e) => e.stopPropagation()}>
        <button className="jv-icon jv-bill-x" onClick={onClose} aria-label={tr('Close')} autoFocus>
          <X size={18} />
        </button>
        <div className="jv-receipt">
          <b>ULTRON</b>
          <p>{tr('Your month with me')}</p>
          {bill.rows.length > 0 && <dl>{bill.rows.map(row)}</dl>}
          <dl>{([['Ads shown', '0'], ['Your data sold', '0']] as [string, string][]).map(row)}</dl>
          <dl className="jv-owe">{row(['YOU OWE', `${way.sign}0`])}</dl>
          <p>{tr('Tip: up to you')}</p>
        </div>
        <div className="jv-bill-ask">
          <h2>{title}</h2>
          <p>{tr('One person builds me. If this month was worth something to you, leave a tip.')}</p>
          <div className="jv-tips" role="group" aria-label={tr('Tip')}>
            {way.tips.map((n, i) => (
              <button key={i} aria-pressed={i === pick} aria-label={`${way.sign}${n}, ${FOR[i] || way.cups[0]}`} onClick={() => (setPick(i === pick ? -1 : i), setSaid(''))}>
                {way.sign}
                {n}
                <small>{tr(FOR[i] || way.cups[cup % way.cups.length])}</small>
              </button>
            ))}
          </div>
          <div className="jv-pay">
            <img src={way.qr} alt={tr(way.alt)} />
            <div>
              <b>{tr('Made by Nitish, in India')}</b>
              <p role="status">
                {said ||
                  (by === 'usdt'
                    ? tr('Send {amount} USDT on the Ethereum (ERC-20) network.', { amount: way.tips[pick] ?? tr('any amount of') })
                    : onPhone()
                      ? tr('Save the QR code, pick it from the gallery in your UPI app, and {type}.', { type })
                      : tr('Scan with any UPI app and {type}.', { type }))}
              </p>
              {by === 'upi' && onNativePhone() && (
                <button className="jv-reset jv-go" onClick={() => void saveQr().then(() => setSaid(tr('Saved to your gallery. In your UPI app, {type}.', { type }))).catch((e) => setSaid(errorText(e)))}>
                  {tr('Download QR')}
                </button>
              )}
              <button className="jv-reset" onClick={() => void navigator.clipboard.writeText(way.id).then(() => setSaid(`Copied: ${way.id}`)).catch(() => setSaid(way.id))}>
                {tr('Copy {name}', { name: tr(way.idName) })}
              </button>
              <button className="jv-later" onClick={() => (setBy(by === 'upi' ? 'usdt' : 'upi'), setPick(-1), setSaid(''))}>
                {tr(way.other)}
              </button>
            </div>
          </div>
          <div className="jv-bill-free">
            {children}
            <button className="jv-reset" onClick={onClose}>
              {tr('Not this time')}
            </button>
          </div>
        </div>
        {foot && <div className="jv-bill-foot">{foot}</div>}
      </section>
    </div>
  );
}
