import "server-only";
import { openLeadText } from "./lead-crypt";
import { prisma } from "@/lib/db";
import { leadFromWebsite } from "@/lib/site-inquiry";

/*
 * A message from the contact form on our own site on the engine (a
 * Website-builder site with no customer) goes the same way as one from
 * today's nextview360.dk: a lead in Leadindbakken under "Fra hjemmesiden",
 * the bell and the admins' e-mail (lib/site-inquiry.ts). A customer's site
 * keeps its messages to itself - they are the customer's, not leads for us.
 */
export async function webLeadIntoArpo(leadId: string): Promise<void> {
  try {
    const lead = await prisma.siteLead.findUnique({ where: { id: leadId }, include: { site: { select: { dealId: true } } } });
    if (!lead || lead.site.dealId) return;
    const dealId = await leadFromWebsite({
      name: lead.name,
      email: lead.email,
      company: lead.company ?? undefined,
      phone: lead.phone ?? undefined,
      interest: lead.interest ?? undefined,
      message: openLeadText(lead.message) ?? undefined,
      page: lead.page ?? undefined,
    });
    if (dealId) await prisma.siteLead.update({ where: { id: lead.id }, data: { dealId } });
  } catch (err) {
    console.error("[webLeadIntoArpo]", err instanceof Error ? err.message : err);
  }
}
