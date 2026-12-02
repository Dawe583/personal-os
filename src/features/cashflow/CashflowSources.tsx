"use client";

import { useId, useMemo, useState } from "react";
import { Card, CardHeader, Field, Select } from "@/components/ui/primitives";
import { cashflowByMonth, type CashEvent, type CashMonth } from "@/lib/cashflow";

const sources = {
  invoice: ["Invoices", "Faktury"],
  job: ["Jobs", "Zakázky"],
  offer: ["Offers", "Nabídky"],
  contract: ["Contract retainers", "Paušály ze smluv"],
  budget: ["Expense baseline", "Běžné výdaje"],
  subscription: ["Subscriptions", "Předplatná"],
  tax: ["Tax advances", "Daňové zálohy"],
  asset: ["Asset instalments", "Splátky majetku"],
} satisfies Record<CashEvent["source"], readonly [string, string]>;

export function CashflowSources({ months, events, cs, money, month }: {
  months: CashMonth[];
  events: CashEvent[];
  cs: boolean;
  money: (minor: number) => string;
  month: (key: string) => string;
}) {
  const title = cs ? "Pohyby podle zdroje" : "Cash movements by source";
  const hint = useId();
  const [source, setSource] = useState<CashEvent["source"]>();
  const { rows, matches } = useMemo(() => cashflowByMonth(months, events, source), [months, events, source]);
  return <Card data-testid="cashflow-sources">
    <CardHeader title={title} />
    <div className="mb-4 flex flex-wrap items-end gap-x-4 gap-y-2">
      <Field label={cs ? "Zdroj peněžních toků" : "Cashflow source"} className="w-full max-w-56">
        <Select value={source ?? ""} aria-describedby={hint} onChange={(event) => {
          const value = event.target.value;
          setSource(Object.hasOwn(sources, value) ? value as CashEvent["source"] : undefined);
        }}>
          <option value="">{cs ? "Všechny zdroje" : "All sources"}</option>
          {Object.entries(sources).map(([key, labels]) => <option key={key} value={key}>{labels[cs ? 1 : 0]}</option>)}
        </Select>
      </Field>
      <p id={hint} className="text-sm text-fg-muted">{cs ? "Filtr mění jen tento rozpis, ne zůstatek ani výhled." : "This filter changes only this breakdown, not your balance or forecast."}</p>
    </div>
    {matches === 0 ? <p role="status" className="text-sm text-fg-muted">{cs ? "Ve zvoleném období pro tento výběr nejsou žádné pohyby." : "No matching movements in this period."}</p> :
      <div className="overflow-x-auto rounded-lg" tabIndex={0} role="region" aria-label={title}>
        <table className="w-full min-w-[280px] text-xs tabular">
          <caption className="sr-only">{title}</caption>
          <thead className="text-fg-muted"><tr>
            <th scope="col" className="py-2 pr-2 text-left">{cs ? "Měsíc" : "Month"}</th>
            <th scope="col" className="px-1 py-2 text-right">{cs ? "Příjmy" : "Inflow"}</th>
            <th scope="col" className="px-1 py-2 text-right">{cs ? "Výdaje" : "Outflow"}</th>
            <th scope="col" className="py-2 pl-2 text-right">{cs ? "Čistý tok" : "Net flow"}</th>
          </tr></thead>
          <tbody>{rows.map((row) => <tr key={row.month} className="border-t border-hairline">
            <th scope="row" className="py-2 pr-2 text-left font-medium whitespace-nowrap">{month(row.month)}</th>
            <td className="px-1 py-2 text-right whitespace-nowrap">{money(row.inflow)}</td>
            <td className="px-1 py-2 text-right whitespace-nowrap">{money(row.outflow)}</td>
            <td className="py-2 pl-2 text-right font-medium whitespace-nowrap">{money(row.net)}</td>
          </tr>)}</tbody>
        </table>
      </div>}
  </Card>;
}
