import { linePlainText } from "@/lib/line-format";
import { xmlAttr, xmlEscape } from "@/lib/qbwc/xml";

/** QuickBooks Desktop customer/job Name max length. */
export const QB_NAME_MAX = 41;
/** RefNumber on InvoiceAdd is short in older company files. */
export const QB_REF_MAX = 11;

export function qbAscii(value: string, max: number) {
  return value
    .replace(/[:\t\n\r]/g, " ")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function qbName(value: string, max = QB_NAME_MAX) {
  return qbAscii(value, max) || "Customer";
}

/** When the homeowner name is already a vendor, jobs hang under this customer instead. */
export const CUSTOMER_ALIAS_SUFFIX = " Cust";

export function customerAliasName(name: string) {
  const base = qbName(name);
  if (base.endsWith(CUSTOMER_ALIAS_SUFFIX)) return base;
  return qbName(qbName(name, QB_NAME_MAX - CUSTOMER_ALIAS_SUFFIX.length) + CUSTOMER_ALIAS_SUFFIX);
}

export function customerJobFullName(customerName: string, jobCode: string) {
  return `${qbName(customerName)}:${qbName(jobCode || "Job")}`;
}

export function qbDate(value: string) {
  const day = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : new Date().toISOString().slice(0, 10);
}

export function qbMoney(value: number) {
  if (!Number.isFinite(value)) return "0.00";
  return value.toFixed(2);
}

export function qbQty(value: number) {
  if (!Number.isFinite(value) || value === 0) return "1";
  return String(Math.round(value * 10000) / 10000);
}

/** QuickBooks rejects Quantity and Rate with opposite signs (discount lines). */
export function signedInvoiceQtyRate(quantity: number, unitCost: number) {
  const qty = !Number.isFinite(quantity) || quantity === 0 ? 1 : quantity;
  const rate = Number.isFinite(unitCost) ? unitCost : 0;
  if (qty * rate < 0) {
    return { quantity: -Math.abs(qty), unitCost: Math.abs(rate) };
  }
  return { quantity: qty, unitCost: rate };
}

export function wrapQbxml(body: string, onError: "continueOnError" | "stopOnError" = "continueOnError") {
  return (
    `<?xml version="1.0" encoding="utf-8"?>\r\n` +
    `<?qbxml version="13.0"?>\r\n` +
    `<QBXML>\r\n` +
    `  <QBXMLMsgsRq onError="${onError}">\r\n` +
    `${body}` +
    `  </QBXMLMsgsRq>\r\n` +
    `</QBXML>`
  );
}

/** Account FullName may be Parent:Child. Colons stay. qbName() would strip them. */
export function qbAccountFullName(value: string) {
  return value
    .replace(/[\t\n\r]/g, " ")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 159);
}

export function customerQueryXml(fullName: string, requestId: string) {
  // FullName is in ORCustomerListQuery; ActiveStatus is in CustomerListFilter.
  // Those groups cannot be combined or QuickBooks rejects the XML as unparseable.
  return wrapQbxml(
    `    <CustomerQueryRq requestID="${xmlEscape(requestId)}">\r\n` +
      `      <FullName>${xmlEscape(fullName)}</FullName>\r\n` +
      `    </CustomerQueryRq>\r\n`,
  );
}

export function customerAddXml(input: {
  requestId: string;
  name: string;
  parentFullName?: string;
  parentListId?: string;
  companyName?: string;
  phone?: string;
  street?: string;
  city?: string;
  state?: string;
  postalCode?: string;
}) {
  // OSR order: Name, IsActive, ParentRef, CompanyName, BillAddress, Phone.
  const phone = qbAscii(input.phone ?? "", 21);
  return wrapQbxml(
    `    <CustomerAddRq requestID="${xmlEscape(input.requestId)}">\r\n` +
      `      <CustomerAdd>\r\n` +
      `        <Name>${xmlEscape(qbName(input.name))}</Name>\r\n` +
      `        <IsActive>true</IsActive>\r\n` +
      // Always FullName, never ListID. ListID in ParentRef/CustomerRef is what
      // started failing after we began remembering IDs from the vendor-alias path.
      (input.parentFullName
        ? `        <ParentRef>\r\n          <FullName>${xmlEscape(input.parentFullName)}</FullName>\r\n        </ParentRef>\r\n`
        : "") +
      (input.companyName?.trim()
        ? `        <CompanyName>${xmlEscape(qbName(input.companyName))}</CompanyName>\r\n`
        : "") +
      addressXml(input, "BillAddress") +
      (phone ? `        <Phone>${xmlEscape(phone)}</Phone>\r\n` : "") +
      `      </CustomerAdd>\r\n` +
      `    </CustomerAddRq>\r\n`,
  );
}

export function itemQueryXml(name: string, requestId: string) {
  return wrapQbxml(
    `    <ItemServiceQueryRq requestID="${xmlEscape(requestId)}">\r\n` +
      `      <FullName>${xmlEscape(name)}</FullName>\r\n` +
      `    </ItemServiceQueryRq>\r\n`,
  );
}

export function itemServiceAddXml(name: string, requestId: string) {
  const item = xmlEscape(qbName(name));
  return wrapQbxml(
    `    <ItemServiceAddRq requestID="${xmlEscape(requestId)}">\r\n` +
      `      <ItemServiceAdd>\r\n` +
      `        <Name>${item}</Name>\r\n` +
      `        <SalesOrPurchase>\r\n` +
      `          <Desc>${item}</Desc>\r\n` +
      `          <Price>0.00</Price>\r\n` +
      `          <AccountRef>\r\n` +
      `            <FullName>Construction Income</FullName>\r\n` +
      `          </AccountRef>\r\n` +
      `        </SalesOrPurchase>\r\n` +
      `      </ItemServiceAdd>\r\n` +
      `    </ItemServiceAddRq>\r\n`,
  );
}

export type QbInvoiceLine = {
  description: string;
  quantity: number;
  unit: string;
  unitCost: number;
};

export type QbInvoiceAddInput = {
  requestId: string;
  customerJobFullName: string;
  customerListId?: string;
  refNumber: string;
  txnDate: string;
  dueDate?: string | null;
  memo?: string;
  itemName: string;
  street?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  lines: QbInvoiceLine[];
};

export function vendorQueryXml(fullName: string, requestId: string) {
  return wrapQbxml(
    `    <VendorQueryRq requestID="${xmlEscape(requestId)}">\r\n` +
      `      <FullName>${xmlEscape(qbName(fullName))}</FullName>\r\n` +
      `    </VendorQueryRq>\r\n`,
  );
}

export function vendorListQueryXml(requestId: string, iteratorId = "") {
  const cont = iteratorId.trim();
  const attrs = cont
    ? ` requestID="${xmlEscape(requestId)}" iterator="Continue" iteratorID="${xmlEscape(cont)}"`
    : ` requestID="${xmlEscape(requestId)}" iterator="Start"`;
  return wrapQbxml(
    `    <VendorQueryRq${attrs}>\r\n` +
      `      <MaxReturned>50</MaxReturned>\r\n` +
      `    </VendorQueryRq>\r\n`,
  );
}

export type QbVendorRow = {
  listId: string;
  name: string;
  isActive: boolean;
  companyName: string;
  firstName: string;
  lastName: string;
  street: string;
  street2: string;
  city: string;
  state: string;
  postalCode: string;
  phone: string;
  altPhone: string;
  fax: string;
  email: string;
  contact: string;
  accountNumber: string;
  vendorType: string;
  terms: string;
  taxId: string;
  creditLimit: string;
  balance: string;
  notes: string;
};

export function readVendorListResponse(xml: string) {
  const vendors: QbVendorRow[] = [];
  const re = /<VendorRet\b[\s\S]*?<\/VendorRet>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml))) {
    const parsed = readVendorRet(match[0]);
    if (parsed) vendors.push(parsed);
  }
  const remaining = Number(xmlAttr(xml, "iteratorRemainingCount") || "0");
  const iteratorId = xmlAttr(xml, "iteratorID");
  const statusCode = xmlAttr(xml, "statusCode") || firstStatusCode(xml);
  const done = remaining <= 0 || !iteratorId || statusCode === "1";
  return { vendors, iteratorId, remaining, done, statusCode };
}

export function accountQueryXml(requestId: string) {
  return wrapQbxml(
    `    <AccountQueryRq requestID="${xmlEscape(requestId)}">\r\n` +
      `      <ActiveStatus>All</ActiveStatus>\r\n` +
      `    </AccountQueryRq>\r\n`,
  );
}

export type QbAccountRet = {
  listId: string;
  name: string;
  fullName: string;
  accountNumber: string;
  accountType: string;
};

export function readAccountListResponse(xml: string): QbAccountRet[] {
  const accounts: QbAccountRet[] = [];
  const re = /<AccountRet\b[\s\S]*?<\/AccountRet>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml))) {
    const block = match[0].replace(/<ParentRef\b[\s\S]*?<\/ParentRef>/gi, "");
    const listId = innerTag(block, "ListID");
    const name = decodeEntities(innerTag(block, "Name"));
    if (!listId || !name) continue;
    accounts.push({
      listId,
      name,
      fullName: decodeEntities(innerTag(block, "FullName")) || name,
      accountNumber: decodeEntities(innerTag(block, "AccountNumber")),
      accountType: innerTag(block, "AccountType"),
    });
  }
  return accounts;
}

export function vendorAddXml(name: string, requestId: string) {
  return wrapQbxml(
    `    <VendorAddRq requestID="${xmlEscape(requestId)}">\r\n` +
      `      <VendorAdd>\r\n` +
      `        <Name>${xmlEscape(qbName(name))}</Name>\r\n` +
      `        <IsActive>true</IsActive>\r\n` +
      `      </VendorAdd>\r\n` +
      `    </VendorAddRq>\r\n`,
  );
}

export function expenseLineXml(input: {
  accountName: string;
  accountListId?: string;
  amount: number;
  memo?: string;
  customerJobFullName?: string;
  customerListId?: string;
}) {
  const memo = qbAscii(input.memo ?? "", 4095);
  const accountListId = input.accountListId?.trim() ?? "";
  const accountRef = accountListId
    ? `<ListID>${xmlEscape(accountListId)}</ListID>`
    : `<FullName>${xmlEscape(qbAccountFullName(input.accountName))}</FullName>`;
  const listId = input.customerListId?.trim() ?? "";
  // CustomerRef on the expense line is what hangs the bill on Customer:Job.
  // ListID only — a mismatched FullName plus continueOnError used to save the
  // bill in Accounts Payable with the job blank. BillAdd uses stopOnError, and
  // the connector will not send the bill until this ListID is the job.
  const customerRef = listId
    ? `          <CustomerRef>\r\n            <ListID>${xmlEscape(listId)}</ListID>\r\n          </CustomerRef>\r\n` +
      `          <BillableStatus>NotBillable</BillableStatus>\r\n`
    : "";
  return (
    `        <ExpenseLineAdd>\r\n` +
    `          <AccountRef>\r\n` +
    `            ${accountRef}\r\n` +
    `          </AccountRef>\r\n` +
    `          <Amount>${xmlEscape(qbMoney(input.amount))}</Amount>\r\n` +
    (memo ? `          <Memo>${xmlEscape(memo)}</Memo>\r\n` : "") +
    customerRef +
    `        </ExpenseLineAdd>\r\n`
  );
}

export function checkAddXml(input: {
  requestId: string;
  bankAccount: string;
  vendor: string;
  refNumber?: string;
  txnDate: string;
  memo?: string;
  accountName: string;
  accountListId?: string;
  amount: number;
  customerJobFullName?: string;
  customerListId?: string;
}) {
  const memo = qbAscii(input.memo ?? "", 4095);
  const ref = qbAscii(input.refNumber ?? "", QB_REF_MAX);
  return wrapQbxml(
    `    <CheckAddRq requestID="${xmlEscape(input.requestId)}">\r\n` +
      `      <CheckAdd>\r\n` +
      `        <AccountRef>\r\n` +
      `          <FullName>${xmlEscape(qbName(input.bankAccount, 31))}</FullName>\r\n` +
      `        </AccountRef>\r\n` +
      `        <PayeeEntityRef>\r\n` +
      `          <FullName>${xmlEscape(qbName(input.vendor))}</FullName>\r\n` +
      `        </PayeeEntityRef>\r\n` +
      (ref ? `        <RefNumber>${xmlEscape(ref)}</RefNumber>\r\n` : "") +
      `        <TxnDate>${xmlEscape(qbDate(input.txnDate))}</TxnDate>\r\n` +
      (memo ? `        <Memo>${xmlEscape(memo)}</Memo>\r\n` : "") +
      `        <IsToBePrinted>false</IsToBePrinted>\r\n` +
      expenseLineXml(input) +
      `      </CheckAdd>\r\n` +
      `    </CheckAddRq>\r\n`,
  );
}

export function txnVoidXml(input: {
  requestId: string;
  txnType: "Check" | "Bill" | "CreditCardCharge";
  txnId: string;
}) {
  return wrapQbxml(
    `    <TxnVoidRq requestID="${xmlEscape(input.requestId)}">\r\n` +
      `      <TxnVoidType>${xmlEscape(input.txnType)}</TxnVoidType>\r\n` +
      `      <TxnID>${xmlEscape(input.txnId)}</TxnID>\r\n` +
      `    </TxnVoidRq>\r\n`,
  );
}

export function billAddXml(input: {
  requestId: string;
  vendor: string;
  refNumber?: string;
  txnDate: string;
  memo?: string;
  accountName: string;
  accountListId?: string;
  amount: number;
  customerJobFullName?: string;
  customerListId?: string;
}) {
  const memo = qbAscii(input.memo ?? "", 4095);
  const ref = qbAscii(input.refNumber ?? "", QB_REF_MAX);
  // stopOnError: continueOnError saves the bill and drops a Customer:Job it
  // cannot resolve, which leaves the cost on a chart account with no job.
  return wrapQbxml(
    `    <BillAddRq requestID="${xmlEscape(input.requestId)}">\r\n` +
      `      <BillAdd>\r\n` +
      `        <VendorRef>\r\n` +
      `          <FullName>${xmlEscape(qbName(input.vendor))}</FullName>\r\n` +
      `        </VendorRef>\r\n` +
      `        <TxnDate>${xmlEscape(qbDate(input.txnDate))}</TxnDate>\r\n` +
      (ref ? `        <RefNumber>${xmlEscape(ref)}</RefNumber>\r\n` : "") +
      (memo ? `        <Memo>${xmlEscape(memo)}</Memo>\r\n` : "") +
      expenseLineXml(input) +
      `      </BillAdd>\r\n` +
      `    </BillAddRq>\r\n`,
    "stopOnError",
  );
}

export function creditCardChargeAddXml(input: {
  requestId: string;
  ccAccount: string;
  vendor: string;
  refNumber?: string;
  txnDate: string;
  memo?: string;
  accountName: string;
  accountListId?: string;
  amount: number;
  customerJobFullName?: string;
  customerListId?: string;
}) {
  const memo = qbAscii(input.memo ?? "", 4095);
  const ref = qbAscii(input.refNumber ?? "", QB_REF_MAX);
  return wrapQbxml(
    `    <CreditCardChargeAddRq requestID="${xmlEscape(input.requestId)}">\r\n` +
      `      <CreditCardChargeAdd>\r\n` +
      `        <AccountRef>\r\n` +
      `          <FullName>${xmlEscape(qbName(input.ccAccount, 31))}</FullName>\r\n` +
      `        </AccountRef>\r\n` +
      `        <PayeeEntityRef>\r\n` +
      `          <FullName>${xmlEscape(qbName(input.vendor))}</FullName>\r\n` +
      `        </PayeeEntityRef>\r\n` +
      `        <TxnDate>${xmlEscape(qbDate(input.txnDate))}</TxnDate>\r\n` +
      (ref ? `        <RefNumber>${xmlEscape(ref)}</RefNumber>\r\n` : "") +
      (memo ? `        <Memo>${xmlEscape(memo)}</Memo>\r\n` : "") +
      expenseLineXml(input) +
      `      </CreditCardChargeAdd>\r\n` +
      `    </CreditCardChargeAddRq>\r\n`,
    "stopOnError",
  );
}

export function receivePaymentAddXml(input: {
  requestId: string;
  customerName: string;
  customerListId?: string;
  txnDate: string;
  refNumber?: string;
  amount: number;
  memo?: string;
  depositAccount?: string;
  invoiceTxnId?: string;
}) {
  const memo = qbAscii(input.memo ?? "", 4095);
  const ref = qbAscii(input.refNumber ?? "", QB_REF_MAX);
  const deposit = qbAscii(input.depositAccount ?? "", 31);
  const txnId = input.invoiceTxnId?.trim() ?? "";
  const listId = input.customerListId?.trim() ?? "";
  // ListID hangs the payment on Customer:Job. FullName is only for a payment
  // that has no job, where the customer itself is the right target.
  const customerRef = listId
    ? `          <ListID>${xmlEscape(listId)}</ListID>\r\n`
    : `          <FullName>${xmlEscape(input.customerName)}</FullName>\r\n`;
  return wrapQbxml(
    `    <ReceivePaymentAddRq requestID="${xmlEscape(input.requestId)}">\r\n` +
      `      <ReceivePaymentAdd>\r\n` +
      `        <CustomerRef>\r\n${customerRef}        </CustomerRef>\r\n` +
      `        <TxnDate>${xmlEscape(qbDate(input.txnDate))}</TxnDate>\r\n` +
      (ref ? `        <RefNumber>${xmlEscape(ref)}</RefNumber>\r\n` : "") +
      `        <TotalAmount>${xmlEscape(qbMoney(input.amount))}</TotalAmount>\r\n` +
      (memo ? `        <Memo>${xmlEscape(memo)}</Memo>\r\n` : "") +
      (deposit
        ? `        <DepositToAccountRef>\r\n          <FullName>${xmlEscape(qbName(deposit, 31))}</FullName>\r\n        </DepositToAccountRef>\r\n`
        : "") +
      // IsAutoApply and AppliedToTxnAdd are an OR group. Sending both is a parse error.
      (txnId
        ? `        <AppliedToTxnAdd>\r\n` +
          `          <TxnID>${xmlEscape(txnId)}</TxnID>\r\n` +
          `          <PaymentAmount>${xmlEscape(qbMoney(input.amount))}</PaymentAmount>\r\n` +
          `        </AppliedToTxnAdd>\r\n`
        : `        <IsAutoApply>true</IsAutoApply>\r\n`) +
      `      </ReceivePaymentAdd>\r\n` +
      `    </ReceivePaymentAddRq>\r\n`,
  );
}

export function invoiceAddXml(input: QbInvoiceAddInput) {
  // OSR order: CustomerRef, TxnDate, RefNumber, BillAddress, ShipAddress,
  // DueDate, Memo, IsToBePrinted, IsToBeEmailed, InvoiceLineAdd.
  const memo = qbAscii(input.memo ?? "", 4095);
  const lines = (input.lines.length
    ? input.lines
    : [{ description: input.memo || "Contract work", quantity: 1, unit: "ls", unitCost: 0 }])
    .map((line) => invoiceLineXml(line, input.itemName))
    .join("");
  return wrapQbxml(
    `    <InvoiceAddRq requestID="${xmlEscape(input.requestId)}">\r\n` +
      `      <InvoiceAdd>\r\n` +
      `        <CustomerRef>\r\n          <FullName>${xmlEscape(input.customerJobFullName)}</FullName>\r\n        </CustomerRef>\r\n` +
      `        <TxnDate>${xmlEscape(qbDate(input.txnDate))}</TxnDate>\r\n` +
      `        <RefNumber>${xmlEscape(qbAscii(input.refNumber, QB_REF_MAX))}</RefNumber>\r\n` +
      addressXml(input, "BillAddress") +
      addressXml(input, "ShipAddress") +
      (input.dueDate ? `        <DueDate>${xmlEscape(qbDate(input.dueDate))}</DueDate>\r\n` : "") +
      (memo ? `        <Memo>${xmlEscape(memo)}</Memo>\r\n` : "") +
      `        <IsToBePrinted>false</IsToBePrinted>\r\n` +
      `        <IsToBeEmailed>false</IsToBeEmailed>\r\n` +
      lines +
      `      </InvoiceAdd>\r\n` +
      `    </InvoiceAddRq>\r\n`,
  );
}

function invoiceLineXml(line: QbInvoiceLine, itemName: string) {
  const raw = [linePlainText(line.description) || line.description, line.unit && line.unit !== "ea" && line.unit !== "ls" ? `(${line.unit})` : ""]
    .filter(Boolean)
    .join(" ");
  const desc = qbAscii(raw, 4095) || qbName(itemName);
  const signed = signedInvoiceQtyRate(line.quantity, line.unitCost);
  return (
    `        <InvoiceLineAdd>\r\n` +
    `          <ItemRef>\r\n` +
    `            <FullName>${xmlEscape(qbName(itemName))}</FullName>\r\n` +
    `          </ItemRef>\r\n` +
    `          <Desc>${xmlEscape(desc)}</Desc>\r\n` +
    `          <Quantity>${xmlEscape(qbQty(signed.quantity))}</Quantity>\r\n` +
    `          <Rate>${xmlEscape(qbMoney(signed.unitCost))}</Rate>\r\n` +
    `        </InvoiceLineAdd>\r\n`
  );
}

function addressXml(
  input: { street?: string; city?: string; state?: string; postalCode?: string },
  tag: "BillAddress" | "ShipAddress" = "BillAddress",
) {
  const street = qbAscii(input.street ?? "", 41);
  const city = qbAscii(input.city ?? "", 31);
  const state = qbAscii(input.state ?? "", 21);
  const zip = qbAscii(input.postalCode ?? "", 13);
  if (!street && !city) return "";
  return (
    `        <${tag}>\r\n` +
    (street ? `          <Addr1>${xmlEscape(street)}</Addr1>\r\n` : "") +
    (city ? `          <City>${xmlEscape(city)}</City>\r\n` : "") +
    (state ? `          <State>${xmlEscape(state)}</State>\r\n` : "") +
    (zip ? `          <PostalCode>${xmlEscape(zip)}</PostalCode>\r\n` : "") +
    `        </${tag}>\r\n`
  );
}

export type QbResponseKind = "found" | "missing" | "ok" | "exists" | "error";

export type QbParsedResponse = {
  kind: QbResponseKind;
  statusCode: string;
  statusMessage: string;
  txnId: string;
  listId: string;
  fullName: string;
};

/** CustomerQuery/ItemQuery status 500: the FullName is not in the company file. */
export function isQbNotFoundMessage(message: string) {
  return /could not be found|not found in QuickBooks|no matching object/i.test(message);
}

export function isQbLockMessage(message: string) {
  return /could not be locked|in use by another user/i.test(message);
}

export type QbExpenseLineRef = {
  customerListId: string;
  customerName: string;
  accountListId: string;
  accountName: string;
};

export function expenseLineRefs(xml: string): QbExpenseLineRef[] {
  const lines = xml.match(/<ExpenseLineRet\b[\s\S]*?<\/ExpenseLineRet>/gi) ?? [];
  return lines.map((line) => {
    const customer = innerBlock(line, "CustomerRef");
    const account = innerBlock(line, "AccountRef");
    return {
      customerListId: innerTag(customer, "ListID"),
      customerName: decodeEntities(innerTag(customer, "FullName")),
      accountListId: innerTag(account, "ListID"),
      accountName: decodeEntities(innerTag(account, "FullName")),
    };
  });
}

/** True when every expense line on the saved bill/charge is hung on a customer or job. */
export function expenseRetHasJobCustomer(xml: string) {
  const lines = expenseLineRefs(xml);
  if (lines.length === 0) return false;
  return lines.every((line) => Boolean(line.customerListId || line.customerName));
}

/** ReceivePaymentRet must name the same Customer:Job the invoice hangs on. */
export function paymentRetMatchesJob(xml: string, jobListId: string, jobFullName = "") {
  const trimmed = xml.trim();
  if (!trimmed || !jobListId.trim()) return false;
  const block = /<ReceivePaymentRet\b[\s\S]*?<\/ReceivePaymentRet>/i.exec(trimmed)?.[0] ?? trimmed;
  const customer = innerBlock(block, "CustomerRef");
  const listId = innerTag(customer, "ListID");
  const name = decodeEntities(innerTag(customer, "FullName"));
  if (listId) return listId === jobListId.trim();
  if (!name || !name.includes(":")) return false;
  const expected = jobFullName.trim();
  return !expected || name === expected;
}

/** Saved bill line is the job we queried, on the chart account we queried. */
export function expenseRetMatchesJob(xml: string, jobListId: string, accountListId = "") {
  const lines = expenseLineRefs(xml);
  if (lines.length === 0 || !jobListId.trim()) return false;
  return lines.every((line) => {
    if (!line.customerListId && !line.customerName) return false;
    if (line.customerListId && line.customerListId !== jobListId) return false;
    if (line.customerName && !line.customerName.includes(":")) return false;
    if (!line.customerListId && !line.customerName.includes(":")) return false;
    if (accountListId && line.accountListId && line.accountListId !== accountListId) return false;
    return true;
  });
}

export function readQbResponse(xml: string, fallbackMessage = ""): QbParsedResponse {
  const trimmed = xml.trim();
  const ret = /<CustomerRet\b[\s\S]*?<\/CustomerRet>/i.exec(trimmed)?.[0] ?? "";
  if (!trimmed && isQbNotFoundMessage(fallbackMessage)) {
    return {
      kind: "missing",
      statusCode: "500",
      statusMessage: fallbackMessage,
      txnId: "",
      listId: "",
      fullName: "",
    };
  }
  const statusCode = xmlAttr(trimmed, "statusCode") || firstStatusCode(trimmed);
  const statusMessage = decodeEntities(
    xmlAttr(trimmed, "statusMessage") || firstStatusMessage(trimmed) || fallbackMessage,
  );
  const txnId = innerTag(trimmed, "TxnID");
  const listId = innerTag(ret, "ListID") || innerTag(trimmed, "ListID");
  // QuickBooks returns "K&A" as "K&amp;A". Saving that escaped name makes the
  // next job add look up a parent that is not on the Customers list.
  const fullName = decodeEntities(innerTag(ret, "FullName") || innerTag(ret, "Name"));
  const parsed = { statusCode, statusMessage, txnId, listId, fullName };
  const code = Number(statusCode);
  if (code === 0 && (txnId || listId || /Ret>/i.test(trimmed))) {
    return { kind: txnId || listId ? "ok" : "found", ...parsed };
  }
  if (code === 0) {
    const hasRet =
      /<(Customer|Vendor|ItemService|Invoice|Check|CreditCardCharge|Bill|ReceivePayment)Ret[\s>]/i.test(
        trimmed,
      );
    return { kind: hasRet ? "found" : "missing", ...parsed };
  }
  // 3100: that exact name is already on a names list (customer, vendor, employee, or other).
  // 3140 is an invalid reference (wrong list type) — not "already exists".
  if (code === 3100 || /already in use|already exists/i.test(statusMessage)) {
    return { kind: "exists", ...parsed };
  }
  // Query FullName/ListID is not in this company file — caller should Add, not stop.
  if (code === 1 || code === 500 || code === 3120 || isQbNotFoundMessage(statusMessage)) {
    return { kind: "missing", ...parsed };
  }
  return { kind: "error", ...parsed };
}

function firstStatusCode(xml: string) {
  const match = /statusCode="(\d+)"/i.exec(xml);
  return match?.[1] ?? "";
}

function firstStatusMessage(xml: string) {
  const match = /statusMessage="([^"]*)"/i.exec(xml);
  return match?.[1] ?? "";
}

function innerTag(xml: string, tag: string) {
  const match = new RegExp(`<${tag}>([^<]*)</${tag}>`, "i").exec(xml);
  return match?.[1]?.trim() ?? "";
}

function innerBlock(xml: string, tag: string) {
  const match = new RegExp(`<${tag}\\b[\\s\\S]*?<\\/${tag}>`, "i").exec(xml);
  return match?.[0] ?? "";
}

function decodedTag(xml: string, tag: string) {
  return decodeEntities(innerTag(xml, tag));
}

function refFullName(xml: string, tag: string) {
  return decodedTag(innerBlock(xml, tag), "FullName");
}

export function readVendorRet(block: string): QbVendorRow | null {
  const name = decodedTag(block, "Name") || decodedTag(block, "FullName");
  if (!name) return null;
  const address = innerBlock(block, "VendorAddress") || innerBlock(block, "BillAddress");
  return {
    listId: decodedTag(block, "ListID"),
    name,
    isActive: innerTag(block, "IsActive").toLowerCase() !== "false",
    companyName: decodedTag(block, "CompanyName"),
    firstName: decodedTag(block, "FirstName"),
    lastName: decodedTag(block, "LastName"),
    street: decodedTag(address, "Addr1"),
    street2: decodedTag(address, "Addr2"),
    city: decodedTag(address, "City"),
    state: decodedTag(address, "State"),
    postalCode: decodedTag(address, "PostalCode"),
    phone: decodedTag(block, "Phone"),
    altPhone: decodedTag(block, "AltPhone"),
    fax: decodedTag(block, "Fax"),
    email: decodedTag(block, "Email"),
    contact: decodedTag(block, "Contact"),
    accountNumber: decodedTag(block, "AccountNumber"),
    vendorType: refFullName(block, "VendorTypeRef"),
    terms: refFullName(block, "TermsRef"),
    taxId: decodedTag(block, "VendorTaxIdent"),
    creditLimit: decodedTag(block, "CreditLimit"),
    balance: decodedTag(block, "Balance"),
    notes: decodedTag(block, "Notes"),
  };
}

function decodeEntities(value: string) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"');
}
