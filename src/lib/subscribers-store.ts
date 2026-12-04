import fs from "fs";
import path from "path";
import nodemailer from "nodemailer";
import { getStoreSettingsFromDb } from "./store-settings";
import { getDbPool } from "./db";
import { rethrowIfDatabaseRequired, jsonWritesAllowed } from "./data-mode";
import { log } from "./logger";

export interface Subscriber {
  id: string;
  email: string;
  subscribedAt: string;
  source: "footer" | "community_banner" | "checkout" | "admin";
  status: "Active" | "Unsubscribed";
}

export interface EmailCampaign {
  id: string;
  subject: string;
  type: "offer" | "coupon" | "new_product" | "announcement";
  headline?: string;
  couponCode?: string;
  discountValue?: string;
  productName?: string;
  productUrl?: string;
  message: string;
  recipientCount: number;
  recipients: string[];
  sentAt: string;
  status: "Sent" | "Failed";
}

const SUBSCRIBERS_FILE = path.join(process.cwd(), "src", "data", "subscribers.json");
const CAMPAIGNS_FILE = path.join(process.cwd(), "src", "data", "email-campaigns.json");

export function mapDbRowToSubscriber(row: any): Subscriber {
  return {
    id: String(row.id),
    email: row.email,
    subscribedAt: row.subscribed_at || (row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString()),
    source: (row.source || "footer") as any,
    status: row.status === "Unsubscribed" ? "Unsubscribed" : "Active",
  };
}

export function mapDbRowToCampaign(row: any): EmailCampaign {
  let recipients: string[] = [];
  if (Array.isArray(row.recipients_json)) {
    recipients = row.recipients_json;
  } else if (typeof row.recipients_json === "string") {
    try {
      recipients = JSON.parse(row.recipients_json);
    } catch {}
  }

  return {
    id: String(row.id),
    subject: row.subject,
    type: (row.campaign_type || "offer") as any,
    headline: row.headline || undefined,
    couponCode: row.coupon_code || undefined,
    discountValue: row.discount_value || undefined,
    message: row.message || "",
    recipientCount: Number(row.recipient_count) || recipients.length,
    recipients,
    sentAt: row.sent_at || (row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString()),
    status: row.status === "Failed" ? "Failed" : "Sent",
  };
}

// ================= Database Operations =================
export async function getSubscribersFromDb(): Promise<Subscriber[]> {
  try {
    const pool = getDbPool();
    if (pool) {
      const res = await pool.query("SELECT * FROM subscribers ORDER BY created_at DESC");
      return res.rows.map(mapDbRowToSubscriber);
    }
  } catch (err: any) {
      rethrowIfDatabaseRequired(err);
    log.error("subscribers-store", err.message, { message: "subscribers-store getSubscribersFromDb error" });
  }
  return getSubscribers();
}

export async function addSubscriberToDb(
  email: string,
  source: "footer" | "community_banner" | "checkout" | "admin" = "footer"
): Promise<{ success: boolean; message: string; subscriber?: Subscriber; isDuplicate?: boolean }> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { success: false, message: "Please provide a valid email address." };
  }

  const id = `sub_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const subscribedAt = new Date().toISOString();

  try {
    const pool = getDbPool();
    if (pool) {
      const checkRes = await pool.query("SELECT * FROM subscribers WHERE LOWER(email) = $1", [cleanEmail]);
      if (checkRes.rows.length > 0) {
        const existing = mapDbRowToSubscriber(checkRes.rows[0]);
        if (existing.status === "Unsubscribed") {
          await pool.query(
            "UPDATE subscribers SET status = 'Active', subscribed_at = $1 WHERE id = $2",
            [subscribedAt, existing.id]
          );
          existing.status = "Active";
          existing.subscribedAt = subscribedAt;
          return { success: true, message: "Welcome back! You have been re-subscribed.", subscriber: existing };
        }
        return {
          success: true,
          message: "You are already subscribed to our newsletter!",
          subscriber: existing,
          isDuplicate: true,
        };
      }

      const insertRes = await pool.query(
        `INSERT INTO subscribers (id, email, source, status, subscribed_at)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [id, cleanEmail, source, "Active", subscribedAt]
      );

      return {
        success: true,
        message: "Thank you for subscribing to Dr Beppy's!",
        subscriber: mapDbRowToSubscriber(insertRes.rows[0]),
      };
    }
  } catch (err: any) {
      rethrowIfDatabaseRequired(err);
    log.error("subscribers-store", err.message, { message: "subscribers-store addSubscriberToDb error" });
  }

  return addSubscriber(email, source);
}

export async function deleteSubscriberFromDb(idOrEmail: string): Promise<boolean> {
  try {
    const pool = getDbPool();
    if (pool) {
      const res = await pool.query("DELETE FROM subscribers WHERE id = $1 OR LOWER(email) = LOWER($1)", [idOrEmail]);
      return (res.rowCount || 0) > 0;
    }
  } catch (err: any) {
      rethrowIfDatabaseRequired(err);
    log.error("subscribers-store", err.message, { message: "subscribers-store deleteSubscriberFromDb error" });
  }

  return deleteSubscriber(idOrEmail);
}

export async function getCampaignsFromDb(): Promise<EmailCampaign[]> {
  try {
    const pool = getDbPool();
    if (pool) {
      const res = await pool.query("SELECT * FROM email_campaigns ORDER BY created_at DESC");
      return res.rows.map(mapDbRowToCampaign);
    }
  } catch (err: any) {
      rethrowIfDatabaseRequired(err);
    log.error("subscribers-store", err.message, { message: "subscribers-store getCampaignsFromDb error" });
  }
  return getCampaigns();
}

export async function deleteCampaignFromDb(id: string): Promise<boolean> {
  try {
    const pool = getDbPool();
    if (pool) {
      const res = await pool.query("DELETE FROM email_campaigns WHERE id = $1", [id]);
      return (res.rowCount || 0) > 0;
    }
  } catch (err: any) {
      rethrowIfDatabaseRequired(err);
    log.error("subscribers-store", err.message, { message: "subscribers-store deleteCampaignFromDb error" });
  }

  return deleteCampaign(id);
}

export async function saveCampaignToDb(campaign: EmailCampaign): Promise<void> {
  try {
    const pool = getDbPool();
    if (pool) {
      await pool.query(
        `INSERT INTO email_campaigns (id, subject, campaign_type, headline, coupon_code, discount_value, message, recipient_count, recipients_json, status, sent_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          campaign.id,
          campaign.subject,
          campaign.type || "coupon",
          campaign.headline || null,
          campaign.couponCode || null,
          campaign.discountValue || null,
          campaign.message,
          campaign.recipientCount,
          JSON.stringify(campaign.recipients),
          campaign.status || "Sent",
          campaign.sentAt,
        ]
      );
      return;
    }
  } catch (err: any) {
      rethrowIfDatabaseRequired(err);
    log.error("subscribers-store", err.message, { message: "subscribers-store saveCampaignToDb error" });
  }

  saveCampaign(campaign);
}

export function buildCampaignEmailHtml(campaign: Omit<EmailCampaign, "id" | "sentAt" | "status" | "recipientCount" | "recipients">): string {
  const currentYear = new Date().getFullYear();

  let specialBlock = "";
  if (campaign.type === "coupon" && campaign.couponCode) {
    specialBlock = `
      <div style="background: linear-gradient(135deg, #052e05 0%, #B81D24 100%); border-radius: 16px; padding: 24px; text-align: center; color: #ffffff; margin: 24px 0;">
        <span style="font-size: 11px; text-transform: uppercase; letter-spacing: 2px; color: #C59B27; font-weight: bold;">SPECIAL DISCOUNT COUPON</span>
        <div style="font-size: 28px; font-weight: 800; letter-spacing: 3px; font-family: monospace; background: #ffffff; color: #052e05; display: inline-block; padding: 10px 24px; border-radius: 12px; margin: 16px 0; border: 2px dashed #C59B27;">
          ${campaign.couponCode}
        </div>
        ${campaign.discountValue ? `<p style="font-size: 14px; color: #FDF2F2; margin: 0 0 16px 0; font-weight: 600;">${campaign.discountValue}</p>` : ""}
        <div>
          <a href="${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}/shop" style="background: #C59B27; color: #052e05; text-decoration: none; font-size: 13px; font-weight: bold; padding: 10px 24px; border-radius: 24px; display: inline-block;">
            Apply Coupon &amp; Shop Now &rarr;
          </a>
        </div>
      </div>
    `;
  } else if (campaign.type === "new_product") {
    specialBlock = `
      <div style="background: #f1f8ee; border: 2px solid #c7dfc5; border-radius: 16px; padding: 24px; text-align: center; margin: 24px 0;">
        <span style="background: #B81D24; color: #ffffff; font-size: 11px; font-weight: bold; text-transform: uppercase; padding: 4px 12px; border-radius: 12px;">NEW PRODUCT LAUNCH</span>
        <h3 style="font-size: 22px; color: #052e05; margin: 14px 0 8px 0; font-family: serif;">${campaign.productName || "New at Dr Beppy's"}</h3>
        <a href="${campaign.productUrl || `${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}/shop`}" style="background: #B81D24; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: bold; padding: 12px 28px; border-radius: 24px; display: inline-block;">
          View Product &amp; Order Now &rarr;
        </a>
      </div>
    `;
  } else if (campaign.type === "offer") {
    specialBlock = `
      <div style="background: #fff8e6; border: 2px solid #ffd480; border-radius: 16px; padding: 24px; text-align: center; margin: 24px 0;">
        <span style="background: #d97706; color: #ffffff; font-size: 11px; font-weight: bold; text-transform: uppercase; padding: 4px 12px; border-radius: 12px;">LIMITED TIME OFFER</span>
        <h3 style="font-size: 20px; color: #78350f; margin: 14px 0 8px 0; font-family: serif;">${campaign.headline || "A special offer for you"}</h3>
        <p style="font-size: 13px; color: #92400e; margin: 0 0 18px 0;">Enjoy our purest healthy staples with special subscriber-only savings.</p>
        <a href="${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}/shop" style="background: #B81D24; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: bold; padding: 12px 28px; border-radius: 24px; display: inline-block;">
          Claim Offer in Shop &rarr;
        </a>
      </div>
    `;
  }

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${campaign.subject}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f7faf6; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1c2e1b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f7faf6; padding: 30px 15px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width: 600px; width: 100%; background-color: #ffffff; border-radius: 20px; overflow: hidden; box-shadow: 0 10px 30px rgba(184,29,36,0.08); border: 1px solid #e1ece0;">
          
          <!-- Header -->
          <tr>
            <td style="background-color: #052e05; padding: 28px 30px; text-align: center;">
              <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-family: serif; letter-spacing: 1px;">
                🌿 Dr Beppy's
              </h1>
              <p style="color: #C59B27; margin: 6px 0 0 0; font-size: 11px; text-transform: uppercase; letter-spacing: 2px;">
                Pure • Natural • Healthy
              </p>
            </td>
          </tr>

          <!-- Body Content -->
          <tr>
            <td style="padding: 35px 35px 25px 35px;">
              <h2 style="color: #052e05; font-size: 22px; font-family: serif; margin-top: 0; margin-bottom: 16px; line-height: 1.3;">
                ${campaign.headline || campaign.subject}
              </h2>
              
              <div style="font-size: 15px; line-height: 1.65; color: #334d35; white-space: pre-line;">
                ${campaign.message}
              </div>

              ${specialBlock}

              <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #e6f0e4; text-align: center;">
                <a href="${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}" style="background-color: #B81D24; color: #ffffff; text-decoration: none; padding: 12px 30px; border-radius: 30px; font-weight: bold; font-size: 14px; display: inline-block;">
                  Visit Dr Beppy's Store
                </a>
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #f1f8ee; padding: 24px 30px; text-align: center; border-top: 1px solid #e2ede0;">
              <p style="font-size: 12px; color: #4a664c; margin: 0 0 8px 0; font-weight: 500;">
                You are receiving this email because you subscribed to updates at Dr Beppy's.
              </p>
              <p style="font-size: 11px; color: #769478; margin: 0;">
                &copy; ${currentYear} Dr Beppy's.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `;
}

export async function sendCampaignBroadcastFromDb(
  campaignData: Omit<EmailCampaign, "id" | "sentAt" | "status" | "recipientCount" | "recipients">
): Promise<{ success: boolean; campaign: EmailCampaign; deliveredCount: number; errors?: string[] }> {
  const subscribers = await getSubscribersFromDb();
  const activeSubscribers = subscribers.filter((s) => s.status === "Active");
  const recipients = activeSubscribers.map((s) => s.email);

  const campaign: EmailCampaign = {
    ...campaignData,
    id: `camp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    sentAt: new Date().toISOString(),
    status: "Sent",
    recipientCount: recipients.length,
    recipients,
  };

  const htmlContent = buildCampaignEmailHtml(campaignData);

  const settings = await getStoreSettingsFromDb();
  const smtpHost = process.env.SMTP_HOST || settings.smtpHost || "smtp.gmail.com";
  const smtpUser = process.env.SMTP_USER || settings.smtpUser;
  const smtpPass = process.env.SMTP_PASS || settings.smtpPass;
  const smtpPort = Number(process.env.SMTP_PORT) || settings.smtpPort || 465;
  const senderName = settings.senderName || settings.storeName || "Dr Beppy's";

  let deliveredCount = recipients.length;
  const smtpConfigured = Boolean(smtpHost && smtpUser && smtpPass);
  let smtpErrorMsg: string | undefined;

  if (smtpConfigured && recipients.length > 0) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: { user: smtpUser, pass: smtpPass },
      });

      let sentSuccess = 0;
      for (const recipient of recipients) {
        try {
          await transporter.sendMail({
            from: `"${senderName}" <${smtpUser}>`,
            to: recipient,
            subject: campaign.subject,
            html: htmlContent,
          });
          sentSuccess++;
        } catch (singleErr) {
          log.error("subscribers-store", singleErr, { message: `Failed to send campaign email to ${recipient}` });
        }
      }
      deliveredCount = sentSuccess;
    } catch (smtpError: any) {
      log.error("subscribers-store", smtpError, { message: "SMTP delivery encountered an issue" });
      smtpErrorMsg = smtpError?.message || "SMTP delivery failed";
    }
  }

  await saveCampaignToDb(campaign);

  return {
    success: true,
    campaign,
    deliveredCount,
    errors: smtpErrorMsg ? [smtpErrorMsg] : undefined,
  };
}

export async function isSmtpConfiguredFromDb(): Promise<boolean> {
  const settings = await getStoreSettingsFromDb();
  const smtpHost = process.env.SMTP_HOST || settings.smtpHost;
  const smtpUser = process.env.SMTP_USER || settings.smtpUser;
  const smtpPass = process.env.SMTP_PASS || settings.smtpPass;
  return Boolean(smtpHost && smtpUser && smtpPass);
}

// ================= Legacy File Helpers (Fallback Only) =================
function ensureDirectoryExists(filePath: string) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function getSubscribers(): Subscriber[] {
  try {
    if (!fs.existsSync(SUBSCRIBERS_FILE)) {
      return [];
    }
    const raw = fs.readFileSync(SUBSCRIBERS_FILE, "utf-8");
    return JSON.parse(raw);
  } catch (error) {
    log.error("subscribers-store", error, { message: "Failed to read subscribers" });
    return [];
  }
}

export function saveSubscribers(subscribers: Subscriber[]): boolean {
  if (!jsonWritesAllowed()) return true; // database is the store; nothing to write locally
  try {
    ensureDirectoryExists(SUBSCRIBERS_FILE);
    fs.writeFileSync(SUBSCRIBERS_FILE, JSON.stringify(subscribers, null, 2), "utf-8");
    return true;
  } catch (error) {
    log.error("subscribers-store", error, { message: "Failed to save subscribers" });
    return false;
  }
}

export function addSubscriber(
  email: string,
  source: "footer" | "community_banner" | "checkout" | "admin" = "footer"
): { success: boolean; message: string; subscriber?: Subscriber; isDuplicate?: boolean } {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { success: false, message: "Please provide a valid email address." };
  }

  const subscribers = getSubscribers();
  const existing = subscribers.find((s) => s.email.toLowerCase() === cleanEmail);

  if (existing) {
    if (existing.status === "Unsubscribed") {
      existing.status = "Active";
      existing.subscribedAt = new Date().toISOString();
      saveSubscribers(subscribers);
      return { success: true, message: "Welcome back! You have been re-subscribed.", subscriber: existing };
    }
    return {
      success: true,
      message: "You are already subscribed to our newsletter!",
      subscriber: existing,
      isDuplicate: true,
    };
  }

  const newSub: Subscriber = {
    id: `sub_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    email: cleanEmail,
    subscribedAt: new Date().toISOString(),
    source,
    status: "Active",
  };

  subscribers.unshift(newSub);
  saveSubscribers(subscribers);
  return { success: true, message: "Thank you for subscribing to Dr Beppy's!", subscriber: newSub };
}

export function deleteSubscriber(idOrEmail: string): boolean {
  const subscribers = getSubscribers();
  const filtered = subscribers.filter(
    (s) => s.id !== idOrEmail && s.email.toLowerCase() !== idOrEmail.toLowerCase()
  );
  if (filtered.length === subscribers.length) return false;
  return saveSubscribers(filtered);
}

export function getCampaigns(): EmailCampaign[] {
  try {
    if (!fs.existsSync(CAMPAIGNS_FILE)) {
      return [];
    }
    const raw = fs.readFileSync(CAMPAIGNS_FILE, "utf-8");
    return JSON.parse(raw);
  } catch (error) {
    log.error("subscribers-store", error, { message: "Failed to read email campaigns" });
    return [];
  }
}

export function saveCampaign(campaign: EmailCampaign): boolean {
  if (!jsonWritesAllowed()) return true; // database is the store; nothing to write locally
  try {
    const campaigns = getCampaigns();
    campaigns.unshift(campaign);
    ensureDirectoryExists(CAMPAIGNS_FILE);
    fs.writeFileSync(CAMPAIGNS_FILE, JSON.stringify(campaigns, null, 2), "utf-8");
    return true;
  } catch (error) {
    log.error("subscribers-store", error, { message: "Failed to save campaign" });
    return false;
  }
}

export function deleteCampaign(id: string): boolean {
  if (!jsonWritesAllowed()) return true; // database is the store; nothing to write locally
  try {
    const campaigns = getCampaigns();
    const filtered = campaigns.filter((c) => c.id !== id);
    if (filtered.length === campaigns.length) return false;
    ensureDirectoryExists(CAMPAIGNS_FILE);
    fs.writeFileSync(CAMPAIGNS_FILE, JSON.stringify(filtered, null, 2), "utf-8");
    return true;
  } catch (error) {
    log.error("subscribers-store", error, { message: "Failed to delete campaign" });
    return false;
  }
}

export function isSmtpConfigured(): boolean {
  const smtpHost = process.env.SMTP_HOST;
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  return Boolean(smtpHost && smtpUser && smtpPass);
}

export async function sendTestSmtpEmail(targetEmail: string): Promise<{ success: boolean; message: string }> {
  const settings = await getStoreSettingsFromDb();
  const smtpHost = process.env.SMTP_HOST || settings.smtpHost || "smtp.gmail.com";
  const smtpUser = process.env.SMTP_USER || settings.smtpUser;
  const smtpPass = process.env.SMTP_PASS || settings.smtpPass;
  const smtpPort = Number(process.env.SMTP_PORT) || settings.smtpPort || 465;
  const senderName = settings.senderName || settings.storeName || "Dr Beppy's";

  if (!smtpHost || !smtpUser || !smtpPass) {
    return {
      success: false,
      message: "SMTP is not configured. Please fill in your SMTP Username / Gmail address and App Password.",
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: { user: smtpUser, pass: smtpPass },
    });

    await transporter.verify();

    await transporter.sendMail({
      from: `"${senderName}" <${smtpUser}>`,
      to: targetEmail,
      subject: "🌿 Test Email from Dr Beppy's",
      html: `
        <div style="font-family: sans-serif; max-width: 500px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px; background: #ffffff;">
          <h2 style="color: #B81D24; margin-top: 0;">🌿 Dr Beppy's SMTP Connected!</h2>
          <p style="color: #374151; font-size: 14px; line-height: 1.6;">
            Congratulations! Your email server connection is working perfectly.
          </p>
          <div style="background: #f0fdf4; border: 1px solid #bbf7d0; padding: 12px; border-radius: 8px; margin: 16px 0;">
            <p style="margin: 0; color: #166534; font-size: 13px;">
              <strong>Delivered to:</strong> ${targetEmail}<br/>
              <strong>Sender:</strong> ${smtpUser}<br/>
              <strong>Date:</strong> ${new Date().toLocaleString("en-IN")}
            </p>
          </div>
          <p style="color: #6b7280; font-size: 12px; margin-bottom: 0;">
            All future subscriber campaigns, coupons, and offers will now be delivered directly to real inboxes.
          </p>
        </div>
      `,
    });

    return {
      success: true,
      message: `Test email successfully delivered to ${targetEmail}! Please check your inbox.`,
    };
  } catch (error: any) {
    log.error("subscribers-store", error, { message: "Test email failed" });
    return {
      success: false,
      message: error?.message || "Failed to connect to SMTP server. Please check your credentials.",
    };
  }
}

