import { expect, test, type BrowserContext, type Page } from "@playwright/test";

const origin = "http://localhost:5175";
const doctor = {
  id: "HAV-D000-000000000901",
  account_type: "DOCTOR",
  first_name: "Fictional",
  last_name: "Doctor",
  phone_number: "+201000000901",
  email: "doctor@example.test",
  clinic_name: "Example Clinic",
  clinic_address: "Example Cairo address",
  specialty: "General",
  professional_license_number: "TEST-901",
  name_ar: "طبيب تجريبي",
  clinic_name_ar: "عيادة تجريبية",
  clinic_address_ar: "عنوان تجريبي بالقاهرة",
  specialty_ar: "طب عام",
  medical_school: "Fictional medical school",
};
const medicines = [
  {
    id: 901,
    name_en: "Example Rx medicine",
    strength: "100 mg",
    dosage_form: "Tablets",
    pack_description: "10 tablets",
    requires_prescription: true,
    dose_unit: "tablet",
  },
  {
    id: 902,
    name_en: "Example OTC medicine",
    strength: "200 mg",
    dosage_form: "Tablets",
    pack_description: "20 tablets",
    requires_prescription: false,
    dose_unit: "tablet",
  },
];
const original = {
  id: "11111111-2222-4333-8444-555555555555",
  reference: "HAVE-RX-FICTIONAL-901",
  status: "ACTIVE",
  patient_phone_number: "+201000000902",
  patient_first_name: "Example",
  patient_last_name: "Patient",
  patient_date_of_birth: "1990-01-01",
  issued_at: "2026-11-08T12:00:00Z",
  expires_at: "2027-06-01T20:59:59Z",
  lines: [
    {
      ...medicines[0],
      product_id: 901,
      instructions: "تعليمات تجريبية فقط",
      quantity: 2,
      refills: 0,
    },
  ],
  doctor,
  letterhead: {},
};

async function fixture(context: BrowserContext, authenticated = true) {
  const state = {
    authenticated,
    logoImage: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lXkAAAAASUVORK5CYII=", "base64"),
    loginStatus: "MFA_REQUIRED",
    enrollment: false,
    lostIssue: false,
    pdfFailure: false,
    issues: [] as Record<string, unknown>[],
    records: [structuredClone(original)],
    profile: { ...doctor },
    letterhead: {
      revision: 1,
      alignment: "center",
      contact_line: "",
      has_logo: false,
      doctor_name: "Fictional Doctor",
      doctor_name_ar: doctor.name_ar,
      clinic_name_ar: doctor.clinic_name_ar,
      header_details: {},
      clinic_name: doctor.clinic_name,
      clinic_address: doctor.clinic_address,
    },
  };
  const calls: { path: string; body: Record<string, unknown>; raw: string }[] =
    [];
  await context.route("**/api/v1/**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    const raw = req.postData() || "";
    const body =
      req.headers()["content-type"]?.includes("application/json") && raw
        ? req.postDataJSON()
        : {};
    calls.push({ path, body, raw });
    let status = 200,
      response: unknown = {};
    if (path.endsWith("/csrf/")) response = { csrf_token: "test-csrf" };
    else if (path.endsWith("/telemetry/events/"))
      return route.fulfill({ status: 204 });
    else if (path.endsWith("/doctors/login/"))
      response = {
        status: state.loginStatus,
        detail: "Application status",
        can_reapply: true,
        rejection_reason: "Missing evidence",
        ...(state.loginStatus === "MFA_REQUIRED"
          ? {
              mfa_token: "test-mfa",
              ...(state.enrollment
                ? {
                    secret: "FICTIONAL-SETUP-SECRET",
                    otpauth_uri: "otpauth://totp/test",
                  }
                : {}),
            }
          : {}),
      };
    else if (
      path.endsWith("/doctors/login/mfa/") ||
      path.endsWith("/doctors/refresh/")
    ) {
      if (path.endsWith("/mfa/")) state.authenticated = true;
      if (!state.authenticated) {
        status = 401;
        response = { detail: "Sign in" };
      } else
        response = {
          doctor,
          access_token: "test-advisor-access",
          expires_in: 900,
        };
    } else if (path.endsWith("/doctors/logout/")) {
      state.authenticated = false;
      return route.fulfill({ status: 204 });
    } else if (path.endsWith("/doctors/signup/"))
      response = { challenge_id: "signup-sms", next_step: "sms" };
    else if (path.endsWith("/doctors/signup/verify/"))
      response =
        body.challenge_id === "signup-sms"
          ? { challenge_id: "signup-email", next_step: "email" }
          : doctor;
    else if (path.endsWith("/password-reset/request/"))
      response = { challenge_id: "reset-sms" };
    else if (path.endsWith("/password-reset/verify/"))
      response = { reset_token: "reset-proof" };
    else if (path.endsWith("/password-reset/complete/"))
      response = { detail: "Updated" };
    else if (!state.authenticated) {
      status = 401;
      response = { detail: "Sign in" };
    } else if (path.endsWith('/doctors/profile/')) {
      if (req.method() === 'PATCH') Object.assign(state.profile, body);
      response = state.profile;
    } else if (path.endsWith('/doctors/profile/phone/request/')) {
      response = { challenge_id: 'fictional-phone-change', expires_in: 600, resend_after: 60 };
    } else if (path.endsWith('/doctors/profile/phone/verify/')) {
      state.authenticated = false;
      response = { detail: 'Phone updated. Sign in again.' };
    } else if (path.endsWith("/patient-search/"))
      response = { items: [{patient_phone_number:original.patient_phone_number,patient_first_name:original.patient_first_name,patient_last_name:original.patient_last_name}] };
    else if (path.endsWith("/patient-lookup/"))
      response = {
        found: true,
        patient_phone_number: original.patient_phone_number,
        patient_first_name: original.patient_first_name,
        patient_last_name: original.patient_last_name,
        patient_date_of_birth: original.patient_date_of_birth,
      };
    else if (path.endsWith("/medicines/search/"))
      response = {
        items: medicines,
        total: medicines.length,
        page: 1,
        page_size: 8,
      };
    else if (
      path.endsWith("/prescriptions/issue/") ||
      path.endsWith("/replace/")
    ) {
      state.issues.push(body);
      {
        const record = {
          ...original,
          ...body,
          id: original.id,
          reference: original.reference,
          lines: (body.lines as Record<string, unknown>[]).map((line) => ({
            ...medicines.find((item) => item.id === line.product_id),
            ...line,
          })),
        };
        state.records = [record as typeof original];
        if (state.lostIssue && state.issues.length === 1)
          return route.abort("failed");
        response = record;
      }
    } else if (path.endsWith("/prescriptions/search/"))
      response = {
        items: state.records,
        total: state.records.length,
        page: 1,
        page_size: 15,
      };
    else if (path.endsWith("/revoke/")) {
      state.records[0]!.status = "REVOKED";
      response = { ...state.records[0], revocation_reason: body.reason };
    } else if (
      path.endsWith("/pdf/") ||
      path.endsWith("/letterhead/preview/")
    ) {
      if (state.pdfFailure) {
        status = 503;
        response = { detail: "PDF temporarily unavailable" };
      } else
        return route.fulfill({
          contentType: "application/pdf",
          body: "%PDF-1.4\nFictional browser download fixture",
        });
    } else if (path.endsWith("/letterhead/logo/") && req.method() === 'GET') {
      return route.fulfill({ contentType:'image/png', body:state.logoImage });
    } else if (path.endsWith("/letterhead/logo/")) {
      state.letterhead.revision++;
      state.letterhead.has_logo = true;
      response = state.letterhead;
    } else if (path.endsWith("/letterhead/")) {
      if (req.method() === "PATCH")
        Object.assign(state.letterhead, body, {
          revision: state.letterhead.revision + 1,
        });
      response = state.letterhead;
    } else if (/\/prescriptions\/[\da-f-]+\/$/.test(path))
      response = state.records[0];
    else {
      status = 404;
      response = { detail: "Unmocked Advisor endpoint " + path };
    }
    await route.fulfill({ status, json: response });
  });
  return { state, calls };
}

async function open(page: Page) {
  await page.goto(origin);
  await expect(
    page.getByRole("heading", { name: "New prescription", exact: true }),
  ).toBeVisible();
}
async function openWorkspaceControls(page: Page) {
 const toggle=page.locator('.advisor-mobile-account');
 if(await toggle.isVisible() && await toggle.getAttribute('aria-expanded')==='false') await toggle.click();
}
async function prescription(page: Page) {
  await page
    .getByLabel("Patient phone number", { exact: true })
    .fill("01000000902");
  await page.getByRole("option").first().click();
  await expect(
    page.getByLabel("Patient first name", { exact: true }),
  ).toHaveValue("Example");
  await page
    .getByRole("checkbox", { name: /confirmed the intended patient/ })
    .check();
  const launcher=page.locator(".advisor-mobile-search-launch");
  if(await launcher.isVisible())await launcher.click();
  await page.locator(".advisor-search input:visible, .advisor-medicine-search-screen[open] input").fill("Example");
  await page
    .locator(".advisor-medicine-results article")
    .first()
    .getByRole("button", { name: "Add", exact: true })
    .click();
  await page.getByLabel("Instruction format", { exact: true }).selectOption("custom");
  await page
    .getByLabel("Instructions", { exact: true })
    .fill("  تعليمات الطبيب كما هي\nFictional instructions only.  ");
  await page.getByLabel("Authorized packs", { exact: true }).fill("2");
  await page
    .getByLabel("Prescription expiry", { exact: true })
    .fill("2027-06-01");
  await page
    .getByRole("button", { name: "Review prescription", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Review prescription", exact: true }),
  ).toBeVisible();
}

test("pending/rejected applications and authenticator enrollment reach fresh MFA sign-in", async ({
  context,
  page,
}) => {
  const { state } = await fixture(context, false);
  await page.goto(origin);
  for (const [status, label] of [
    ["WAITING_FOR_APPROVAL", "Waiting for approval"],
    ["REJECTED", "Application rejected"],
  ]) {
    state.loginStatus = status!;
    await page.getByLabel("Phone number", { exact: true }).fill("01000000901");
    await page
      .getByLabel("Password", { exact: true })
      .fill("Fictional password 901!");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: label!, exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Back", exact: true }).click();
  }
  state.loginStatus = "MFA_REQUIRED";
  state.enrollment = true;
  await page.getByLabel("Phone number", { exact: true }).fill("01000000901");
  await page
    .getByLabel("Password", { exact: true })
    .fill("Fictional password 901!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("FICTIONAL-SETUP-SECRET")).toBeVisible();
  await expect(page.locator(".advisor-authenticator-qr svg")).toBeVisible();
  await page.route("**/doctors/login/mfa/", route => route.fulfill({
    status: 401, json: { detail: "Incorrect authentication code." },
  }), { times: 1 });
  const code = page.getByLabel("Verification code", { exact: true });
  await code.fill("000000");
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("That code was not accepted");
  await expect(page.getByRole("alert")).toHaveCSS("border-inline-start-width", "3px");
  await expect(code).toHaveValue("");
  await expect(code).toBeFocused();
  await page.getByLabel("Verification code", { exact: true }).fill("123456");
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "New prescription", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => JSON.stringify(localStorage) + JSON.stringify(sessionStorage),
    ),
  ).not.toContain("test-advisor-access");
});

test("password recovery finishes at sign-in", async ({
  context,
  page,
}) => {
  await fixture(context, false);
  await page.goto(origin);
  await page
    .getByRole("button", { name: "Recover password", exact: true })
    .click();
  await page.getByLabel("Phone number", { exact: true }).fill("01000000901");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Verification code", { exact: true }).fill("333333");
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  await page
    .getByLabel("New password", { exact: true })
    .fill("Fictional replacement 901!");
  await page
    .getByLabel("Confirm password", { exact: true })
    .fill("Fictional replacement 901!");
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  await expect(
    page.getByText("Password updated. Sign in again.", { exact: true }),
  ).toBeVisible();
});

test("issue preserves instructions, uses Cairo expiry and survives a PDF failure", async ({
  context,
  page,
}) => {
  const { state } = await fixture(context);
  await open(page);
  await prescription(page);
  await page
    .getByRole("button", { name: "Issue prescription", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Prescription issued", exact: true }),
  ).toBeVisible();
  expect(state.issues[0]!.expires_at).toBe("2027-06-01T20:59:59.999Z");
  expect(
    (state.issues[0]!.lines as Record<string, unknown>[])[0]!.instructions,
  ).toBe("  تعليمات الطبيب كما هي\nFictional instructions only.  ");
  state.pdfFailure = true;
  await page.getByRole("button", { name: "Download PDF", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "PDF temporarily unavailable",
  );
  state.pdfFailure = false;
  let finishPdf!: () => void;
  const pdfResponse = new Promise<void>(resolve => { finishPdf = resolve; });
  await page.route("**/prescriptions/*/pdf/", async route => {
    await pdfResponse;
    await route.fulfill({
      contentType: "application/pdf",
      body: "%PDF-1.4\nFictional delayed browser download fixture",
    });
  }, { times: 1 });
  const download = page.waitForEvent("download");
  const pdf = page.getByRole("button", { name: "Download PDF", exact: true });
  const originalButton = await pdf.boundingBox();
  await pdf.click();
  await expect(pdf).toHaveAttribute("aria-busy", "true");
  expect(await pdf.locator(".have-button-pending-mark svg").count()).toBeGreaterThan(0);
  expect(await pdf.boundingBox()).toEqual(originalButton);
  finishPdf();
  expect((await download).suggestedFilename()).toBe(
    original.reference + ".pdf",
  );
  expect(state.issues).toHaveLength(1);
  await page
    .getByRole("button", { name: "Start another", exact: true })
    .click();
  await expect(
    page.getByLabel("Patient phone number", { exact: true }),
  ).toHaveValue("");
});

test("Advisor history shows a centered loading mark while search stays usable", async ({ context, page }) => {
  await fixture(context);
  await page.addInitScript(() => localStorage.setItem("have:advisor:appearance", "dark"));
  let finishSearch!: () => void;
  const searchResponse = new Promise<void>(resolve => { finishSearch = resolve; });
  await page.route("**/prescriptions/search/", async route => {
    await searchResponse;
    await route.fulfill({ json: { items: [], page: 1, page_size: 25, total: 0 } });
  });
  await open(page);
  await page.getByRole("button", { name: "My prescriptions", exact: true }).click();
  const loader = page.locator('.have-brand-loading');
  await expect(loader).toBeVisible();
  await expect(loader).toHaveCSS('min-block-size', '144px');
  await expect(loader.locator('svg:visible')).toHaveAttribute('width', '76');
  await expect(page.getByLabel('Reference or exact patient phone')).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Filters' })).toBeEnabled();
  finishSearch();
  await expect(loader).toHaveCount(0);
});

test("issuing requires no extra authenticator prompt", async ({ context, page }) => {
  const { calls } = await fixture(context);
  await open(page);
  await prescription(page);
  await page.getByRole('button', { name: 'Issue prescription', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Prescription issued', exact: true })).toBeVisible();
  expect(calls.some(call => call.path.endsWith('/reauth/'))).toBe(false);
});

test("uncertain signing retries the original action rather than sending a new prescription", async ({
  context,
  page,
}) => {
  const { state } = await fixture(context);
  state.lostIssue = true;
  await open(page);
  await prescription(page);
  await page
    .getByRole("button", { name: "Issue prescription", exact: true })
    .click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "Unable to reach",
  );
  await page
    .getByRole("button", { name: "Issue prescription", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Prescription issued", exact: true }),
  ).toBeVisible();
  expect(state.issues[1]).toEqual(state.issues[0]);
});

test("history date boundaries, corrected replacement and revocation use existing records", async ({
  context,
  page,
}) => {
  const { calls, state } = await fixture(context);
  await open(page);
  await page
    .getByRole("button", { name: "My prescriptions", exact: true })
    .click();
  await page.getByRole("button", {name:"Filters",exact:true}).click();
  await page.getByLabel("From date", { exact: true }).fill("2027-06-01");
  await page.getByLabel("To date", { exact: true }).fill("2027-06-01");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect
    .poll(
      () =>
        calls
          .filter((call) => call.path.endsWith("/prescriptions/search/"))
          .at(-1)?.body.end,
    )
    .toBe("2027-06-01T20:59:59.999Z");
  await page.locator(".advisor-history-row").first().click();
  await page
    .getByRole("button", { name: "Issue corrected replacement", exact: true })
    .click();
  await page
    .getByRole("checkbox", { name: /confirmed the intended patient/ })
    .check();
  await page
    .getByLabel("Reason for correction", { exact: true })
    .fill("Correct written instructions");
  await page
    .getByRole("button", { name: "Review prescription", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Issue prescription", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Prescription issued", exact: true }),
  ).toBeVisible();
  expect(
    calls.some(
      (call) =>
        call.path.endsWith("/replace/") &&
        call.body.reason === "Correct written instructions",
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Start another", exact: true })
    .click();
  await expect(
    page.getByLabel("Reason for correction", { exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "My prescriptions", exact: true })
    .click();
  await page.locator(".advisor-history-row").first().click();
  await page
    .getByRole("button", { name: "Revoke prescription", exact: true })
    .click();
  await page
    .getByLabel("Reason", { exact: true })
    .fill("Patient-facing test reason");
  await page
    .locator(".advisor-revoke-form")
    .getByRole("button", { name: "Revoke prescription", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText("Revoked");
  await expect(page.getByRole("dialog").locator(".sd-droop")).toBeVisible();
  expect(state.records[0]!.status).toBe("REVOKED");
});

test("letterhead changes use returned revisions for logo and provide a PDF preview", async ({
  context,
  page,
}) => {
  const { calls, state } = await fixture(context);
  await open(page);
  state.logoImage = Buffer.from(await page.evaluate(() => {
    const canvas=document.createElement('canvas');canvas.width=160;canvas.height=80;
    const ctx=canvas.getContext('2d')!;ctx.fillStyle='#5d5294';ctx.fillRect(0,0,160,80);
    ctx.fillStyle='white';ctx.font='bold 22px sans-serif';ctx.fillText('CLINIC +',18,48);
    return canvas.toDataURL('image/png').split(',')[1]!;
  }), 'base64');
  await page
    .getByRole("button", { name: "Clinic letterhead", exact: true })
    .click();
  await expect(page.getByLabel('Doctor name in English (without Dr.)', { exact:true })).toHaveCount(0);
  await expect(page.getByLabel('Doctor name in Arabic (without د.)', { exact:true })).toHaveCount(0);
  await page
    .getByLabel("Optional clinic contact line", { exact: true })
    .fill("Example contact line");
  await page
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(page.getByRole("status")).toHaveText("Letterhead saved");
  await page
    .getByLabel(/PNG or JPEG · up to 2 MiB/)
    .setInputFiles({
      name: "logo.png",
      mimeType: "image/png",
      buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lXkAAAAASUVORK5CYII=",
        "base64",
      ),
    });
  await page.getByRole("button", { name: "Upload logo", exact: true }).click();
  await expect(
    page.locator('.advisor-logo-heading').getByText("Saved", { exact: true }),
  ).toBeVisible();
  expect(
    calls.find((call) => call.path.endsWith("/letterhead/logo/"))!.raw,
  ).toContain("2");
  await expect(page.locator('.advisor-clinic-logo')).toBeVisible();
  expect(await page.locator('.advisor-clinic-logo').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await page.reload();
  await page.getByRole('button', { name:'Clinic letterhead', exact:true }).click();
  await expect(page.locator('.advisor-clinic-logo')).toBeVisible();
  if (process.env.E2E_VISUAL === 'true') await page.screenshot({ path:'test-results/advisor-letterhead-logo.png',fullPage:true });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download preview", exact: true }).click();
  expect((await download).suggestedFilename()).toBe(
    "clinic-letterhead-preview.pdf",
  );
});

test("logout discards a late patient lookup and private data does not return after signing in", async ({
  context,
  page,
}) => {
  await fixture(context);
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await context.route("**/api/v1/advisor/patient-lookup/", async (route) => {
    await waiting;
    await route.fulfill({ json: { found: true, ...original } });
  });
  await open(page);
  await page
    .getByLabel("Patient phone number", { exact: true })
    .fill("01000000902");
  await page.getByRole("option").first().click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  release();
  await expect(page.getByText("Example Patient", { exact: true })).toHaveCount(
    0,
  );
});

test('doctor profile edits only permitted clinic fields and verifies a new phone before signing out', async ({ context, page }) => {
  const { calls, state } = await fixture(context);
  await open(page);
  await page.getByRole('button', { name: 'Clinic letterhead', exact: true }).click();
  const profile = page.locator('.advisor-profile');
  await profile.locator('summary').click();
  await expect(profile.getByText('Fictional Doctor', { exact: true })).toBeVisible();
  await expect(profile.locator('input[name="first_name"]')).toHaveCount(0);
  await profile.getByLabel('Clinic name in English', { exact: true }).fill('Updated fictional clinic');
  await profile.getByLabel('Clinic name in Arabic', { exact: true }).fill('عيادة تجريبية محدثة');
  await profile.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(profile.getByRole('status')).toHaveText('Letterhead saved');
  expect(state.profile.clinic_name).toBe('Updated fictional clinic');
  const update = calls.find(call => call.path.endsWith('/doctors/profile/') && call.body.clinic_name);
  expect(update?.body).not.toHaveProperty('first_name');
  expect(update?.body).not.toHaveProperty('medical_school');
  await profile.getByLabel('New phone number', { exact: true }).fill('01000000999');
  await profile.getByRole('button', { name: 'Send verification code', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toHaveCount(0);
  await profile.getByLabel('Verification code', { exact: true }).fill('123456');
  await profile.getByRole('button', { name: 'Verify and change number', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  expect(calls.find(call => call.path.endsWith('/profile/phone/verify/'))?.body.challenge_id).toBe('fictional-phone-change');
});

test("desktop and phone RTL workspace keep forms and dialogs within the viewport", async ({
  context,
  page,
}) => {
  await fixture(context);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await open(page);
  await prescription(page);
  await expect(page.getByRole("dialog")).toBeVisible();
  const dialogBox = await page.getByRole("dialog").boundingBox();
  expect(dialogBox!.x).toBeGreaterThan(300);
  expect(dialogBox!.y).toBeGreaterThan(0);
  if (process.env.E2E_VISUAL === "true")
    await page.screenshot({ path: "test-results/advisor-desktop-review.png" });
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.setViewportSize({ width: 375, height: 850 });
  await openWorkspaceControls(page);
  await page.getByRole("button", { name: "العربية", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 2,
    ),
  ).toBe(true);
  if (process.env.E2E_VISUAL === "true")
    await page.screenshot({
      path: "test-results/advisor-phone-arabic.png",
      fullPage: true,
    });
});


test('structured instructions use catalogue units, schedules and explicit omission', async ({ context, page }) => {
  const { state } = await fixture(context);
  await open(page);
  await prescription(page);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByLabel('Instruction format', { exact: true }).selectOption('structured');
  await page.getByLabel('Amount per dose', { exact: true }).fill('1');
  await page.getByRole('button', { name:'Increase dose', exact:true }).click();
  await expect(page.getByLabel('Amount per dose', { exact:true })).toHaveValue('2');
  await page.getByRole('button', { name:'Decrease dose', exact:true }).click();
  await expect(page.getByLabel('Amount per dose', { exact:true })).toHaveValue('1');
  await page.getByLabel('Schedule', { exact: true }).selectOption('times');
  await page.getByLabel('Dose time 1', { exact: true }).fill('12:00');
  await page.getByRole('button', { name: 'Add time', exact: true }).click();
  await page.getByLabel('Dose time 2', { exact: true }).fill('21:30');
  await page.getByLabel('Food instructions', { exact: true }).selectOption('after');
  await page.getByLabel('Treatment duration', { exact: true }).selectOption('days');
  await page.getByLabel('Treatment length', { exact: true }).fill('3');
  await expect(page.locator('.advisor-dose-unit')).toContainText('tablet(s)');
  await expect(page.locator('.advisor-instruction-preview')).toContainText('21:30');
  if (process.env.E2E_VISUAL === 'true') {
    await page.screenshot({ path: 'test-results/advisor-dosage-desktop.png', fullPage: true });
    await page.setViewportSize({ width:375, height:850 });
    await openWorkspaceControls(page);
    await page.getByRole('button', { name:'العربية', exact:true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+2)).toBe(true);
    await page.screenshot({ path:'test-results/advisor-dosage-phone.png',fullPage:true });
    await page.getByRole('button', { name:'English', exact:true }).click();
  }
  await page.getByRole('button', { name:'Review prescription',exact:true }).click();
  await page.getByRole('button', { name:'Issue prescription',exact:true }).click();
  await expect(page.getByRole('heading', { name:'Prescription issued',exact:true })).toBeVisible();
  expect(state.issues[0]!.lines).toEqual([expect.objectContaining({ dosage:expect.objectContaining({ mode:'structured',amount:'1',schedule:'times',times:['12:00','21:30'],duration_count:3 }) })]);
  await page.getByRole('button', { name:'Start another',exact:true }).click();
  await prescription(page);
  await page.getByRole('button', { name:'Back',exact:true }).click();
  await page.getByLabel('Instruction format', { exact:true }).selectOption('none');
  await expect(page.getByLabel('Instructions', { exact:true })).toHaveCount(0);
  await expect(page.locator('.advisor-instruction-preview')).toContainText('No instructions recorded');
});


test('liquid dose controls step by 0.1 mL while allowing manual fractional entry', async ({ context, page }) => {
  await fixture(context);
  await context.route('**/api/v1/advisor/medicines/search/', route => route.fulfill({ json:{ items:[{...medicines[0],dosage_form:'Oral suspension',dose_unit:'mL'}],total:1,page:1,page_size:8 } }));
  await open(page);
  await page.getByLabel('Search medicine name or strength',{exact:true}).fill('Example');
  await page.getByRole('button',{name:'Add',exact:true}).click();
  const amount=page.getByLabel('Amount per dose',{exact:true});
  await amount.fill('1');
  await page.getByRole('button',{name:'Increase dose',exact:true}).click();
  await expect(amount).toHaveValue('1.1');
  await amount.fill('0.25');
  await amount.press('ArrowUp');
  await expect(amount).toHaveValue('0.35');
  expect(await amount.evaluate((input:HTMLInputElement)=>input.validity.valid)).toBe(true);
});

test('live medicine search ignores old responses and clearing preserves selected lines', async ({context,page}) => {
  await fixture(context);
  let release: (() => void) | undefined;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  await context.route('**/api/v1/advisor/medicines/search/', async route => {
    const query = route.request().postDataJSON().query;
    if(query==='older') await waiting;
    await route.fulfill({json:{items:[{...medicines[0],name_en:query==='older'?'Old result':'Current result'}],total:1,page:1,page_size:8}});
  });
  await open(page);
  const search=page.getByLabel('Search medicine name or strength',{exact:true});
  await search.fill('older');
  await page.waitForRequest(r=>r.url().includes('medicines/search/')&&r.postDataJSON().query==='older');
  await search.fill('current');
  await expect(page.locator('.advisor-medicine-results')).toContainText('Current result');
  release!();
  await expect(page.locator('.advisor-medicine-results')).not.toContainText('Old result');
  await page.locator('.advisor-medicine-results').getByRole('button',{name:'Add',exact:true}).click();
  await search.clear();
  await expect(page.locator('.advisor-prescription-line')).toContainText('Current result');
  await expect(page.locator('.advisor-medicine-results article')).toHaveCount(0);
});

test('appearance follows system, persists a manual choice and preserves prescription entries', async ({context,page}) => {
  await fixture(context);
  await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});
  await open(page);
  await expect(page.locator('html')).toHaveAttribute('data-advisor-theme','dark');
  await page.getByLabel('Patient phone number',{exact:true}).fill('01000000902');
  await page.getByRole('option').first().click();
  await expect(page.getByLabel('Patient first name',{exact:true})).toHaveValue('Example');
  await openWorkspaceControls(page);
  await page.getByRole('radio',{name:'Light',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('data-advisor-theme','light');
  await expect(page.getByLabel('Patient first name',{exact:true})).toHaveValue('Example');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-advisor-theme','light');
  for(const width of [1440,820,390]) for(const theme of ['light','dark']) {
    await page.setViewportSize({width,height:950});
    await openWorkspaceControls(page);
    await page.getByRole('radio',{name:theme==='light'?'Light':'Dark',exact:true}).click();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
    await page.screenshot({path:`test-results/advisor-modern-${theme}-${width}.png`,fullPage:true});
  }
});

test('redesign review set covers two-line editing, history and letterhead in both themes', async ({context,page}) => {
 await fixture(context); await page.setViewportSize({width:1440,height:1000}); await open(page);
 await prescription(page); await page.getByRole('button',{name:'Back',exact:true}).click();
 await page.getByLabel('Search medicine name or strength',{exact:true}).fill('Example');
 await page.locator('.advisor-medicine-results article').nth(1).getByRole('button',{name:'Add',exact:true}).click();
 for(const theme of ['light','dark']) {
   await openWorkspaceControls(page);
   await page.getByRole('radio',{name:theme==='light'?'Light':'Dark',exact:true}).click();
   await page.screenshot({path:`test-results/advisor-modern-editor-${theme}.png`,fullPage:true});
 }
 page.on('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'My prescriptions',exact:true}).click();
 await expect(page.locator('.advisor-history-row').first()).toBeVisible();
 await page.screenshot({path:'test-results/advisor-modern-history.png',fullPage:true});
 await page.getByRole('button',{name:'Clinic letterhead',exact:true}).click();
 await expect(page.locator('.advisor-letterhead-sample')).toBeVisible();
 await page.screenshot({path:'test-results/advisor-modern-letterhead.png',fullPage:true});
});

test('patient prefix suggestions require selection, accept digits only and clear the old identity', async ({context,page}) => {
  await fixture(context);
  await context.route('**/api/v1/advisor/patient-search/', route => route.fulfill({json:{items:[
    {patient_phone_number:'+201203288877',patient_first_name:'First',patient_last_name:'Patient'},
    {patient_phone_number:original.patient_phone_number,patient_first_name:'Example',patient_last_name:'Patient'}
  ]}}));
  await open(page);
  const phone=page.getByRole('combobox',{name:'Patient phone number'});
  await phone.fill('abc٠١٢٠٣٢');
  await expect(phone).toHaveValue('012032');
  await expect(page.getByRole('option')).toHaveCount(2);
  await expect(page.getByLabel('Patient first name',{exact:true})).toHaveValue('');
  await phone.press('ArrowDown'); await phone.press('ArrowDown'); await phone.press('Enter');
  await expect(page.getByLabel('Patient first name',{exact:true})).toHaveValue('Example');
  await phone.fill('012033');
  await expect(page.getByLabel('Patient first name',{exact:true})).toHaveValue('');
  await expect(page.getByRole('checkbox',{name:/confirmed the intended patient/})).not.toBeChecked();
  await expect(page.getByRole('button',{name:'Find patient',exact:true})).toHaveCount(0);
});

test('medicine results occupy a fixed grid and profile identity is readable in dark mode', async ({context,page}) => {
  await fixture(context);
  await page.setViewportSize({width:1600,height:1000}); await open(page);
  const results=page.locator('.advisor-medicine-results');
  const before=(await results.boundingBox())!.height;
  await page.getByLabel('Search medicine name or strength',{exact:true}).fill('Example');
  await expect(results.locator('article')).toHaveCount(2);
  const after=(await results.boundingBox())!.height;
  expect(Math.abs(after-before)).toBeLessThan(2);
  const cards=await results.locator('article').all();
  expect((await cards[0]!.boundingBox())!.y).toBe((await cards[1]!.boundingBox())!.y);
  await openWorkspaceControls(page);
  await page.getByRole('radio',{name:'Dark',exact:true}).click();
  await page.screenshot({path:'test-results/advisor-premium-results.png',fullPage:true});
  page.on('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Clinic letterhead',exact:true}).click();
  await page.locator('.advisor-profile > summary').click();
  const identity=page.locator('.advisor-profile-identity');
  await expect(identity).toContainText('Fictional Doctor');
  const colors=await identity.evaluate(el=>({foreground:getComputedStyle(el).color,background:getComputedStyle(el).backgroundColor}));
  expect(colors.foreground).not.toBe(colors.background);
  await page.screenshot({path:'test-results/advisor-premium-profile-dark.png',fullPage:true});
});


test('patient confirmation requires a selected patient or complete valid manual details', async ({context,page}) => {
  await fixture(context); await open(page);
  const confirmation=page.getByRole('checkbox',{name:/confirmed the intended patient/});
  const phone=page.getByRole('combobox',{name:'Patient phone number'});
  await expect(confirmation).toBeDisabled();
  await phone.fill('01000000902');
  await expect(confirmation).toBeDisabled();
  await page.getByRole('option').first().click();
  await expect(confirmation).toBeEnabled();
  await phone.fill('012032');
  await expect(confirmation).toBeDisabled();
  await page.getByLabel('Patient first name',{exact:true}).fill('Manual');
  await page.getByLabel('Patient last name',{exact:true}).fill('Patient');
  await page.getByLabel('Date of birth',{exact:true}).fill('1990-01-01');
  await expect(confirmation).toBeDisabled();
  await phone.fill('01203288877');
  await page.getByLabel('Patient first name',{exact:true}).fill('Manual');
  await page.getByLabel('Patient last name',{exact:true}).fill('Patient');
  await page.getByLabel('Date of birth',{exact:true}).fill('1990-01-01');
  await expect(confirmation).toBeEnabled();
  await page.getByLabel('Date of birth',{exact:true}).fill('2099-01-01');
  await expect(confirmation).toBeDisabled();
});

test('instruction preview uses dark surfaces with readable text in English and Arabic', async ({context,page}) => {
  await fixture(context); await open(page); await prescription(page);
  await page.getByRole('button',{name:'Back',exact:true}).click();
  await page.getByLabel('Instruction format',{exact:true}).selectOption('structured');
  await page.getByLabel('Amount per dose',{exact:true}).fill('2');
  await page.getByLabel('Schedule',{exact:true}).selectOption('meals');
  await page.getByRole('checkbox',{name:'Lunch',exact:true}).check();
  await page.getByLabel('Food instructions',{exact:true}).selectOption('after');
  await page.getByLabel('Treatment duration',{exact:true}).selectOption('ongoing');
  await openWorkspaceControls(page);
  await page.getByRole('radio',{name:'Dark',exact:true}).click();
  for(const language of ['en','ar']) {
    if(language==='ar') { await openWorkspaceControls(page); await page.getByRole('button',{name:'العربية',exact:true}).click(); }
    const colors=await page.locator('.advisor-instruction-preview').evaluate(element=>{
      const luminance=(value:string)=>{
        const channels=value.match(/[\d.]+/g)!.slice(0,3).map(Number).map(c=>{const n=c/255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4;});
        return .2126*channels[0]!+.7152*channels[1]!+.0722*channels[2]!;
      };
      const style=getComputedStyle(element),foreground=luminance(style.color),background=luminance(style.backgroundColor);
      return {background,ratio:(Math.max(foreground,background)+.05)/(Math.min(foreground,background)+.05)};
    });
    expect(colors.background).toBeLessThan(.15); expect(colors.ratio).toBeGreaterThanOrEqual(4.5);
    await page.screenshot({path:`test-results/advisor-instruction-dark-${language}.png`,fullPage:true});
  }
});

test('medicine result boundaries allow page scrolling and paper stays white in dark mode', async ({context,page}) => {
  await fixture(context); await page.setViewportSize({width:1440,height:800}); await open(page);
  await page.getByLabel('Search medicine name or strength',{exact:true}).fill('Example');
  const results=page.locator('.advisor-medicine-results');
  await expect(results.locator('article')).toHaveCount(2);
  await results.scrollIntoViewIfNeeded(); await results.hover();
  await results.evaluate(element=>{element.scrollTop=0;});
  const before=await page.evaluate(()=>scrollY);
  expect(before).toBeGreaterThan(0);
  await page.mouse.wheel(0,-350);
  await expect.poll(()=>page.evaluate(()=>scrollY)).toBeLessThan(before);
  await openWorkspaceControls(page);
  await page.getByRole('radio',{name:'Dark',exact:true}).click();
  page.on('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Clinic letterhead',exact:true}).click();
  const paper=page.locator('.advisor-letterhead-sample');
  await expect(paper).toBeVisible();
  const colors=await paper.evaluate(element=>({background:getComputedStyle(element).backgroundColor,text:getComputedStyle(element).color}));
  expect(colors).toEqual({background:'rgb(255, 255, 255)',text:'rgb(41, 43, 49)'});
});

test('pending patient selection blocks confirmation until the selected identity arrives',async({context,page})=>{
 await fixture(context);
 let release!:()=>void; const waiting=new Promise<void>(resolve=>{release=resolve;});
 await context.route('**/api/v1/advisor/patient-lookup/',async route=>{await waiting;await route.fulfill({json:{found:true,...original}});});
 await open(page);
 await page.getByRole('combobox',{name:'Patient phone number'}).fill('01000000902');
 await page.getByLabel('Patient first name',{exact:true}).fill('Manual');
 await page.getByLabel('Patient last name',{exact:true}).fill('Patient');
 await page.getByLabel('Date of birth',{exact:true}).fill('1990-01-01');
 await page.getByRole('option').first().click();
 const confirmation=page.getByRole('checkbox',{name:/confirmed the intended patient/});
 await expect(confirmation).toBeDisabled();
 release();
 await expect(page.getByLabel('Patient first name',{exact:true})).toHaveValue('Example');
 await expect(confirmation).toBeEnabled(); await expect(confirmation).not.toBeChecked();
});

test('letterhead protects unsaved edits and retains them through logo upload',async({context,page})=>{
 const {state}=await fixture(context);await open(page);
 await page.getByRole('button',{name:'Clinic letterhead',exact:true}).click();
 const contact=page.getByLabel('Optional clinic contact line',{exact:true});
 await contact.fill('Unsaved clinic contact');
 await page.locator('input[type=file]').setInputFiles({name:'logo.png',mimeType:'image/png',buffer:state.logoImage});
 await page.getByRole('button',{name:'Upload logo',exact:true}).click();
 await expect(contact).toHaveValue('Unsaved clinic contact');
 let prompted=false;
 page.once('dialog',async dialog=>{prompted=true;await dialog.dismiss();});
 await page.getByRole('button',{name:'My prescriptions',exact:true}).click();
 expect(prompted).toBe(true);
 await expect(contact).toHaveValue('Unsaved clinic contact');
});

test('meal instructions require a meal before review and contextual help works on hover, focus and tap',async({context,page})=>{
 await fixture(context);await open(page);await prescription(page);
 await page.getByRole('button',{name:'Back',exact:true}).click();
 const help=page.getByRole('button',{name:'About Permitted refills',exact:true});
 await help.hover(); await expect(page.getByRole('tooltip')).toContainText('Additional supplies');
 await help.press('Escape');await expect(page.getByRole('tooltip')).toHaveCount(0);
 await page.getByLabel('Authorized packs',{exact:true}).focus();
 await help.focus();await expect(page.getByRole('tooltip')).toBeVisible();
 await help.press('Escape');
 await page.setViewportSize({width:390,height:850});await help.click();
 await expect(page.getByRole('tooltip')).toBeVisible();
 const box=await page.getByRole('tooltip').boundingBox();expect(box!.x+box!.width).toBeLessThanOrEqual(390);
 await help.press('Escape');
 await page.getByLabel('Instruction format',{exact:true}).selectOption('structured');
 await page.getByLabel('Amount per dose',{exact:true}).fill('1');
 await page.getByLabel('Schedule',{exact:true}).selectOption('meals');
 await page.getByLabel('Food instructions',{exact:true}).selectOption('after');
 await page.getByLabel('Treatment duration',{exact:true}).selectOption('days');
 await page.getByLabel('Treatment length',{exact:true}).fill('3');
 await page.getByRole('button',{name:'Review prescription',exact:true}).click();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(page.getByRole('alert')).toContainText('Select at least one meal');
});

test('premium help fits its full explanation without scrollbars in both themes and languages',async({context,page})=>{
 test.setTimeout(60000);
 await fixture(context);await open(page);await prescription(page);
 await page.getByRole('button',{name:'Back',exact:true}).click();
 for(const language of ['en','ar']) {
   if(language==='ar'){await openWorkspaceControls(page);await page.getByRole('button',{name:'العربية',exact:true}).click(); }
   for(const theme of ['light','dark']) {
     await openWorkspaceControls(page);
     await page.getByRole('radio',{name:language==='en'?(theme==='light'?'Light':'Dark'):(theme==='light'?'فاتح':'داكن'),exact:true}).click();
     for(const width of [1440,390,320]) {
       await page.setViewportSize({width,height:width===320?568:900});
       const help=page.locator('.advisor-prescription-line > .advisor-form-grid .advisor-info-help button').last();
       await help.click();
       const popup=page.getByRole('tooltip');await expect(popup).toBeVisible();
       await expect(popup).toHaveAttribute("data-closing","false");
       const metrics=await popup.evaluate(el=>({scrollHeight:el.scrollHeight,clientHeight:el.clientHeight,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,overflow:getComputedStyle(el).overflowY,textBottom:el.querySelector("p")!.getBoundingClientRect().bottom,box:el.getBoundingClientRect().toJSON()}));
       expect(metrics.overflow).toBe("visible");
       expect(metrics.textBottom).toBeLessThanOrEqual(metrics.box.bottom);
       expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth+1);
       expect(metrics.box.x).toBeGreaterThanOrEqual(0);expect(metrics.box.right).toBeLessThanOrEqual(width);
       expect(metrics.box.y).toBeGreaterThanOrEqual(0);expect(metrics.box.bottom).toBeLessThanOrEqual(width===320?568:900);
       await popup.evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(animation=>animation.finished.catch(()=>{}))));
       if(width===390||width===1440)await page.screenshot({path:`test-results/advisor-help-premium-${language}-${theme}-${width}.png`,fullPage:true});
       await help.press('Escape');await expect(popup).toHaveCount(0);
     }
   }
 }
});

test('mobile navigation has a compact header, bottom destinations and preserves inputs through account controls',async({context,page})=>{
 await fixture(context); await page.setViewportSize({width:390,height:850});await open(page);
 const nav=page.getByRole('navigation',{name:'Doctor workspace'});
 await expect(page.locator('.advisor-topbar')).toBeHidden();
 const header=await page.locator('.advisor-sidebar').boundingBox();expect(header!.height).toBeLessThan(90);
 const navBox=await nav.boundingBox();expect(navBox!.y+navBox!.height).toBeLessThanOrEqual(850);
 await page.getByRole('button',{name:'My prescriptions',exact:true}).click();
 await expect(page.getByRole('heading',{name:'My prescriptions',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'New prescription',exact:true}).click();
 const phone=page.locator('.advisor-patient-finder input');await phone.fill('012032');
 await openWorkspaceControls(page);
 await expect(page.locator('.advisor-topbar')).toBeVisible();
 await page.getByRole('radio',{name:'Dark',exact:true}).click();
 await page.getByRole('button',{name:'العربية',exact:true}).click();
 await expect(phone).toHaveValue('012032');
 await page.locator('.advisor-mobile-close').click();await expect(page.locator('.advisor-topbar')).toBeHidden();
 const suggestionsClose=page.locator('.advisor-popover-heading button');
 if(await suggestionsClose.isVisible()) await suggestionsClose.click();
 await page.screenshot({path:'test-results/advisor-mobile-navigation-ar.png'});
 await page.setViewportSize({width:320,height:568});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await openWorkspaceControls(page);await page.keyboard.press('Escape');
 await expect(page.locator('.advisor-mobile-account')).toBeFocused();
});

test('reduced motion suppresses Advisor navigation and appearance animations',async({context,page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});await fixture(context);await open(page);
 await page.getByRole('button',{name:'My prescriptions',exact:true}).click();
 await page.getByRole('radio',{name:'Dark',exact:true}).click();
 await expect(page.locator('html')).toHaveAttribute('data-advisor-theme','dark');
 expect(await page.evaluate(()=>document.getAnimations().filter(animation=>animation.playState==='running').length)).toBe(0);
});

test('numeric editors allow clearing zero and consistently step dose, packs, refills and duration',async({context,page})=>{
 const {state}=await fixture(context);await open(page);await prescription(page);
 await page.getByRole('button',{name:'Back',exact:true}).click();
 const refills=page.getByLabel('Permitted refills',{exact:true});
 await expect(refills).toHaveValue('0');await refills.fill('');await expect(refills).toHaveValue('');
 await refills.pressSequentially('2');await expect(refills).toHaveValue('2');
 await page.getByRole('button',{name:'Increase Permitted refills',exact:true}).click();await expect(refills).toHaveValue('3');
 await page.getByRole('button',{name:'Decrease Authorized packs',exact:true}).click();await expect(page.getByLabel('Authorized packs',{exact:true})).toHaveValue('1');
 await page.getByLabel('Instruction format',{exact:true}).selectOption('structured');
 const amount=page.getByLabel('Amount per dose',{exact:true});await amount.fill('1');
 await page.getByRole('button',{name:'Increase dose',exact:true}).click();await expect(amount).toHaveValue('2');
 await amount.press('ArrowDown');await expect(amount).toHaveValue('1');
 await page.getByLabel('Schedule',{exact:true}).selectOption('daily');
 const daily=page.getByLabel('Doses per day',{exact:true});await daily.fill('');await expect(daily).toHaveValue('');
 await page.getByRole('button',{name:'Increase Doses per day',exact:true}).click();await expect(daily).toHaveValue('1');
 await page.getByLabel('Treatment duration',{exact:true}).selectOption('days');
 await page.getByRole('button',{name:'Increase Treatment length',exact:true}).click();
 await expect(page.getByLabel('Treatment length',{exact:true})).toHaveValue('1');
 await openWorkspaceControls(page);await page.getByRole('radio',{name:'Dark',exact:true}).click();
 if(await page.locator('.advisor-mobile-close').isVisible())await page.locator('.advisor-mobile-close').click();
 await page.screenshot({path:'test-results/advisor-number-controls-dark.png',fullPage:true});
 await page.getByRole('button',{name:'Review prescription',exact:true}).click();
 await page.getByRole('button',{name:'Issue prescription',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Prescription issued',exact:true})).toBeVisible();
 const lines=state.issues[0]!.lines as {quantity:number;refills:number}[];
 expect(lines[0]!.quantity).toBe(1);expect(lines[0]!.refills).toBe(3);
});

test('responsive filters, native dates and account close control stay within their surfaces',async({context,page})=>{
 await fixture(context);await page.setViewportSize({width:1440,height:900});await open(page);
 await page.getByRole('button',{name:'My prescriptions',exact:true}).click();
 const toggle=page.getByRole('button',{name:'Filters',exact:true});
 await expect(toggle).toHaveAttribute('aria-expanded','false');
 await expect(page.getByLabel('From date',{exact:true})).toBeHidden();
 await toggle.click();await page.getByLabel('From date',{exact:true}).fill('2026-11-01');
 await toggle.click();await expect(page.locator('.advisor-filter-summary')).toContainText('2026-11-01');
 await toggle.click();await expect(page.getByLabel('From date',{exact:true})).toHaveValue('2026-11-01');
 for(const width of [1440,768,390,320]){
  await page.setViewportSize({width,height:900});
  await page.locator('.advisor-filter-tray').evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{}))));
  const dates=await page.locator('.advisor-date-range input').evaluateAll(inputs=>inputs.map(input=>({field:input.parentElement!.getBoundingClientRect().toJSON(),box:input.getBoundingClientRect().toJSON()})));
  for(const date of dates){expect(date.box.right).toBeLessThanOrEqual(date.field.right+1);expect(date.box.left).toBeGreaterThanOrEqual(date.field.left-1);}
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  if(width<=390)expect(dates[1]!.box.top).toBeGreaterThan(dates[0]!.box.bottom);
  if(width===390||width===1440)await page.screenshot({path:`test-results/advisor-aligned-history-${width}.png`,fullPage:true});
 }
 await openWorkspaceControls(page);
 const panel=await page.locator('.advisor-topbar').boundingBox();const close=await page.locator('.advisor-mobile-close').boundingBox();
 expect(close!.x+close!.width).toBeLessThanOrEqual(panel!.x+panel!.width-8);expect(close!.y).toBeGreaterThanOrEqual(panel!.y+8);
 const icon=await page.locator('.advisor-mobile-close svg').boundingBox();
 expect(Math.abs(icon!.x+icon!.width/2-(close!.x+close!.width/2))).toBeLessThan(1);
 expect(Math.abs(icon!.y+icon!.height/2-(close!.y+close!.height/2))).toBeLessThan(1);
 await page.screenshot({path:'test-results/advisor-account-centered.png'});
 await expect(page.locator('.advisor-language-flag')).toHaveAttribute('data-country','EG');
});

test('mobile authentication secondary actions have readable internal padding',async({context,page})=>{
 await fixture(context,false);await page.setViewportSize({width:390,height:844});await page.goto(origin);
 for(const label of ['Apply as a doctor','Recover password']){
  const button=page.getByRole('button',{name:label,exact:true});await expect(button).toBeVisible();
  const padding=await button.evaluate(el=>({start:parseFloat(getComputedStyle(el).paddingInlineStart),end:parseFloat(getComputedStyle(el).paddingInlineEnd),height:el.getBoundingClientRect().height}));
  expect(padding.start).toBeGreaterThanOrEqual(14);expect(padding.end).toBeGreaterThanOrEqual(14);expect(padding.height).toBeGreaterThanOrEqual(44);
 }
 await page.screenshot({path:'test-results/advisor-auth-padding-mobile.png',fullPage:true});
});


test('duration uses one joined control and incomplete instructions carry a warning',async({context,page})=>{
 await fixture(context);await open(page);await prescription(page);await page.getByRole('button',{name:'Back',exact:true}).click();
 await page.getByLabel('Instruction format',{exact:true}).selectOption('structured');
 await expect(page.locator('.advisor-incomplete')).toBeHidden();
 await page.getByLabel('Amount per dose',{exact:true}).fill('1');
 await page.getByLabel('Schedule',{exact:true}).selectOption('daily');
 await page.getByLabel('Doses per day',{exact:true}).fill('2');
 await page.getByLabel('Treatment duration',{exact:true}).selectOption('weeks');
 await page.getByLabel('Treatment length',{exact:true}).fill('3');
 await expect(page.locator('.advisor-incomplete')).toHaveCount(0);
 await expect(page.locator('.advisor-duration-control')).toContainText('Weeks');
 await expect(page.locator('summary button')).toHaveCount(0);
 await page.locator('.advisor-prescription-line > summary').click();
 await expect(page.locator('.advisor-line-summary')).toBeVisible();
 await page.locator('.advisor-prescription-line > summary').click();
 await expect(page.locator('.advisor-medicine-card').getByRole('button',{name:'Remove',exact:true})).toBeVisible();
 await page.getByLabel('Treatment length',{exact:true}).fill('');
 await expect(page.locator('.advisor-incomplete')).toBeHidden();
 await page.locator('.advisor-prescription-line > summary').click();
 await expect(page.locator('.advisor-incomplete')).toBeVisible();
 await expect(page.locator('.advisor-medicine-card > .advisor-remove-medicine')).toBeVisible();
 await page.locator('.advisor-prescription-line > summary').click();
 await page.getByLabel('Treatment length',{exact:true}).fill('2');
 await page.getByRole('radio',{name:'Dark',exact:true}).click();
 const colors=await page.locator('.advisor-duration-control option').first().evaluate(el=>({bg:getComputedStyle(el).backgroundColor,ink:getComputedStyle(el).color}));
 expect(colors.bg).not.toBe('rgb(255, 255, 255)');expect(colors.bg).not.toBe(colors.ink);
 const count=await page.locator('.advisor-duration-control .advisor-number-control').boundingBox();const unit=await page.locator('.advisor-duration-control select').boundingBox();
 expect(count!.width).toBeLessThan(unit!.width);
 await page.screenshot({path:'test-results/advisor-duration-red-remove.png',fullPage:true});
 await page.locator('.advisor-medicine-card > .advisor-remove-medicine').click();await expect(page.locator('.advisor-medicine-card')).toHaveCount(0);
});

test('desktop medicine finder stretches with the prescription editor',async({context,page})=>{
 await fixture(context);await page.setViewportSize({width:1440,height:900});await open(page);await prescription(page);
 await page.getByRole('button',{name:'Back',exact:true}).click();
 const finder=await page.locator('.advisor-medicine-finder').boundingBox();
 const editor=await page.locator('.advisor-line-editor').boundingBox();
 expect(Math.abs(finder!.height-editor!.height)).toBeLessThan(2);
 expect(await page.locator('.advisor-medicine-results').evaluate(el=>getComputedStyle(el).overflowY)).toBe('auto');
});


test('mobile search screen preserves the prescription, clears selection and handles empty versus no matches',async({context,page})=>{
 await fixture(context);await page.setViewportSize({width:390,height:844});await open(page);
 const phone=page.getByLabel('Patient phone number',{exact:true});await phone.fill('012032');
 await page.locator('.advisor-mobile-search-launch').click();
 const screen=page.getByRole('dialog',{name:'Add medicine',exact:true});
 const input=screen.getByLabel('Search medicine name or strength',{exact:true});
 await expect(input).toBeFocused();await expect(screen).toContainText('Search by medicine name or strength.');
 await input.fill('Example');await expect(screen.locator('article')).toHaveCount(2);
 await screen.getByRole('button',{name:'Back',exact:true}).click();await expect(screen).not.toBeVisible();
 await expect(phone).toHaveValue('012032');
 await page.locator('.advisor-mobile-search-launch').click();await expect(input).toHaveValue('Example');
 await screen.getByRole('button',{name:'Add',exact:true}).first().click();await expect(screen).not.toBeVisible();
 await expect(page.locator('.advisor-medicine-card')).toHaveCount(1);
 await page.locator('.advisor-mobile-search-launch').click();await expect(input).toHaveValue('');
 await context.route('**/api/v1/advisor/medicines/search/',route=>route.fulfill({json:{items:[],total:0,page:1,page_size:8}}));
 await input.fill('Missing');await expect(screen).toContainText('No eligible medicines found');
 await screen.getByRole('button',{name:'Clear search',exact:true}).click();await expect(screen).toContainText('Search by medicine name or strength.');
 await expect(screen).not.toContainText('No eligible medicines found');
 await page.keyboard.press('Escape');await expect(screen).not.toBeVisible();
});

test('mobile search header and results fit reduced viewport space independently',async({context,page})=>{
 await fixture(context);await page.setViewportSize({width:390,height:460});await open(page);
 await page.locator('.advisor-mobile-search-launch').click();
 const screen=page.getByRole('dialog',{name:'Add medicine',exact:true});
 const input=screen.getByLabel('Search medicine name or strength',{exact:true});await input.fill('Example');
 await expect(screen.locator('article')).toHaveCount(2);
 const field=await input.boundingBox();const results=await screen.locator('.advisor-medicine-screen-results').boundingBox();
 expect(field!.y).toBeGreaterThanOrEqual(0);expect(results!.y).toBeGreaterThan(field!.y+field!.height);
 expect(results!.y+results!.height).toBeLessThanOrEqual(460);
 await page.screenshot({path:'test-results/advisor-mobile-search-screen.png'});
});
