import { useState, useEffect, type FormEvent } from "react";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { FileText, Eye, Save, Clock, Circle, Download, Share2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { syncMobileContentToWebsite, mobileTermsContent, mobilePrivacyContent } from "@/utils/mobile-content-sync";
import type { Json } from "@/integrations/supabase/types";

const FOOTER_SETTING_KEY = "landing_footer_content";
const DEFAULT_FOOTER_FORM = {
  brandBlurb: "Nigeria’s best bill payments platform—powering airtime, data, entertainment, utilities, gaming, education and financial services with instant settlement, enterprise-grade security and a delightful orange-and-milk experience.",
  companyTitle: "Company",
  serviceTitle: "Services",
  legalTitle: "Legal",
  connectTitle: "Connect",
  companyLinks: [
    ["About Netpay", "/about"],
    ["Contact", "/contact"],
    ["Features", "/features"],
    ["FAQ", "/faq"],
    ["Help and Support", "/support"],
    ["Download", "/download"],
  ].map(([label, href]) => `${label} | ${href}`).join("\n"),
  serviceLinks: [
    ["Airtime", "/airtime"],
    ["Data", "/data"],
    ["Electricity", "/buy/electricity"],
    ["Cable TV", "/buy/cable-tv"],
    ["Education", "/buy/education"],
    ["Wallet", "/wallet"],
    ["Transfers", "/buy/transfer"],
  ].map(([label, href]) => `${label} | ${href}`).join("\n"),
  legalLinks: [
    ["Terms and Conditions", "/terms-and-conditions"],
    ["Privacy Policy", "/privacy-policy"],
    ["Contact", "/contact"],
    ["Help and Support", "/support"],
  ].map(([label, href]) => `${label} | ${href}`).join("\n"),
  socialLinks: [
    ["x", "Twitter / X", "https://twitter.com/netpay"],
    ["instagram", "Instagram", "https://instagram.com/netpay"],
    ["facebook", "Facebook", "https://facebook.com/netpay"],
    ["whatsapp", "WhatsApp", "https://wa.me/2347067398399"],
  ].map((row) => row.join(" | ")).join("\n"),
  contactEmail: "support@netppay.com",
  cacNote: "Registered with the Corporate Affairs Commission (CAC), RC: RN7062973.",
  copyright: "Netpay World Enterprise Ltd. NetPay is the digital payments service for Nigeria.",
  registration: "Corporate Affairs Commission Registration: RN7062973.",
};

type FooterForm = typeof DEFAULT_FOOTER_FORM;

function listToText(value: unknown, fields: string[]): string {
  if (!Array.isArray(value)) return "";
  return value
    .map((item) => {
      if (!item || typeof item !== "object") return "";
      const row = item as Record<string, unknown>;
      return fields.map((field) => String(row[field] || "")).join(" | ");
    })
    .filter(Boolean)
    .join("\n");
}

function textToRows(value: string, fieldNames: string[]): Record<string, string>[] {
  return value.split(/\r?\n/).filter((line) => line.trim()).map((line, index) => {
    const values = line.split("|").map((part) => part.trim());
    if (values.length !== fieldNames.length || values.some((part) => !part)) {
      throw new Error(`Line ${index + 1} must contain ${fieldNames.length} values separated by |.`);
    }
    return Object.fromEntries(fieldNames.map((field, fieldIndex) => [field, values[fieldIndex]]));
  }).filter((row) => Object.values(row).some(Boolean));
}

function footerFormFromSetting(value: unknown): FooterForm {
  if (!value || typeof value !== "object" || Array.isArray(value)) return DEFAULT_FOOTER_FORM;
  const content = value as Record<string, unknown>;
  return {
    brandBlurb: String(content.brandBlurb || DEFAULT_FOOTER_FORM.brandBlurb),
    companyTitle: String(content.companyTitle || DEFAULT_FOOTER_FORM.companyTitle),
    serviceTitle: String(content.serviceTitle || DEFAULT_FOOTER_FORM.serviceTitle),
    legalTitle: String(content.legalTitle || DEFAULT_FOOTER_FORM.legalTitle),
    connectTitle: String(content.connectTitle || DEFAULT_FOOTER_FORM.connectTitle),
    companyLinks: Array.isArray(content.companyLinks) ? listToText(content.companyLinks, ["label", "href"]) : DEFAULT_FOOTER_FORM.companyLinks,
    serviceLinks: Array.isArray(content.serviceLinks) ? listToText(content.serviceLinks, ["label", "href"]) : DEFAULT_FOOTER_FORM.serviceLinks,
    legalLinks: Array.isArray(content.legalLinks) ? listToText(content.legalLinks, ["label", "href"]) : DEFAULT_FOOTER_FORM.legalLinks,
    socialLinks: Array.isArray(content.socialLinks) ? listToText(content.socialLinks, ["key", "label", "url"]) : DEFAULT_FOOTER_FORM.socialLinks,
    contactEmail: typeof content.contactEmail === "string" ? content.contactEmail : DEFAULT_FOOTER_FORM.contactEmail,
    cacNote: typeof content.cacNote === "string" ? content.cacNote : DEFAULT_FOOTER_FORM.cacNote,
    copyright: typeof content.copyright === "string" ? content.copyright : DEFAULT_FOOTER_FORM.copyright,
    registration: typeof content.registration === "string" ? content.registration : DEFAULT_FOOTER_FORM.registration,
  };
}

interface ContentPage {
  id: string;
  page_type: string;
  title: string;
  content: string;
  meta_description: string | null;
  is_published: boolean;
  last_updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export default function ContentManagement() {
  const [pages, setPages] = useState<ContentPage[]>([]);
  const [selectedPage, setSelectedPage] = useState<ContentPage | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isPreviewDialogOpen, setIsPreviewDialogOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [footerForm, setFooterForm] = useState<FooterForm>(DEFAULT_FOOTER_FORM);
  const [isSavingFooter, setIsSavingFooter] = useState(false);
  const [lastUpdate, setLastUpdate] = useState(new Date());

  useEffect(() => {
    fetchPages();
    fetchFooterContent();

    // Real-time subscription
    const channel = supabase
      .channel('content-management')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'content_pages',
        },
        (payload) => {
          console.log('Content change detected:', payload);
          fetchPages();
          setLastUpdate(new Date());
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const fetchPages = async () => {
    const { data, error } = await supabase
      .from("content_pages")
      .select("*")
      .order("page_type");

    if (error) {
      console.error("Error fetching pages:", error);
      toast.error("Failed to load content pages");
      return;
    }

    setPages(data || []);
  };

  const fetchFooterContent = async () => {
    const { data, error } = await supabase
      .from("app_settings")
      .select("setting_value")
      .eq("setting_key", FOOTER_SETTING_KEY)
      .maybeSingle();

    if (error) {
      console.error("Error fetching landing footer content:", error);
      toast.error("Failed to load landing footer content");
      return;
    }

    if (data) setFooterForm(footerFormFromSetting(data.setting_value));
  };

  const handleSaveFooter = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSavingFooter(true);
    try {
      const content = {
        brandBlurb: footerForm.brandBlurb.trim(),
        companyTitle: footerForm.companyTitle.trim(),
        serviceTitle: footerForm.serviceTitle.trim(),
        legalTitle: footerForm.legalTitle.trim(),
        connectTitle: footerForm.connectTitle.trim(),
        companyLinks: textToRows(footerForm.companyLinks, ["label", "href"]),
        serviceLinks: textToRows(footerForm.serviceLinks, ["label", "href"]),
        legalLinks: textToRows(footerForm.legalLinks, ["label", "href"]),
        socialLinks: textToRows(footerForm.socialLinks, ["key", "label", "url"]),
        contactEmail: footerForm.contactEmail.trim(),
        cacNote: footerForm.cacNote.trim(),
        copyright: footerForm.copyright.trim(),
        registration: footerForm.registration.trim(),
      };

      for (const link of [...content.companyLinks, ...content.serviceLinks, ...content.legalLinks]) {
        if (!link.href.startsWith("/") && !/^https?:\/\//i.test(link.href)) {
          throw new Error(`Link "${link.label}" must use an internal /path or an http(s) URL.`);
        }
      }

      for (const social of content.socialLinks) {
        if (!["x", "instagram", "facebook", "whatsapp", "youtube"].includes(social.key)) {
          throw new Error(`Unsupported social icon "${social.key}". Use x, instagram, facebook, whatsapp, or youtube.`);
        }
        if (!/^https:\/\//i.test(social.url)) {
          throw new Error(`Social link "${social.label}" must use an https:// URL.`);
        }
      }

      if (content.contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(content.contactEmail)) {
        throw new Error("Enter a valid contact email address.");
      }

      const { error } = await supabase.from("app_settings").upsert(
        {
          setting_key: FOOTER_SETTING_KEY,
          setting_value: content as Json,
          setting_category: "system",
          description: "Content, links, and social media shown in the Expo web landing page footer",
        },
        { onConflict: "setting_key" },
      );
      if (error) throw error;

      toast.success("Landing page footer updated");
    } catch (error) {
      console.error("Error saving landing footer content:", error);
      toast.error(error instanceof Error ? error.message : "Failed to save landing footer content");
    } finally {
      setIsSavingFooter(false);
    }
  };

  const handleEdit = (page: ContentPage) => {
    setSelectedPage(page);
    setIsEditDialogOpen(true);
  };

  const handlePreview = (page: ContentPage) => {
    setSelectedPage(page);
    setIsPreviewDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedPage) return;

    setIsSaving(true);
    const formData = new FormData(e.currentTarget);

    const { data: { user } } = await supabase.auth.getUser();

    const updates = {
      title: formData.get("title") as string,
      content: formData.get("content") as string,
      meta_description: formData.get("meta_description") as string,
      is_published: formData.get("is_published") === "true",
      last_updated_by: user?.id,
    };

    const { error } = await supabase
      .from("content_pages")
      .update(updates)
      .eq("id", selectedPage.id);

    if (error) {
      console.error("Error updating page:", error);
      toast.error("Failed to update page");
    } else {
      toast.success("Page updated successfully");
      fetchPages();
      setIsEditDialogOpen(false);
    }

    setIsSaving(false);
  };

  const handleTogglePublish = async (pageId: string, currentStatus: boolean) => {
    const { error } = await supabase
      .from("content_pages")
      .update({ is_published: !currentStatus })
      .eq("id", pageId);

    if (error) {
      toast.error("Failed to update publish status");
      return;
    }

    toast.success(currentStatus ? "Page unpublished" : "Page published");
    fetchPages();
  };

  const getPageTypeLabel = (type: string) => {
    return type
      .split("_")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");
  };

  const handleSyncMobileContent = async () => {
    setIsSyncing(true);
    try {
      await syncMobileContentToWebsite(supabase);
      toast.success("Mobile content synced successfully! Terms and Privacy Policy updated.");
      fetchPages();
      setLastUpdate(new Date());
    } catch (error: any) {
      console.error("Error syncing mobile content:", error);
      toast.error(error.message || "Failed to sync mobile content");
    } finally {
      setIsSyncing(false);
    }
  };

  const renderMarkdown = (content: string) => {
    // Simple markdown to HTML conversion for preview
    return content
      .split("\n")
      .map((line) => {
        if (line.startsWith("# ")) return `<h1 class="text-3xl font-bold mb-4">${line.slice(2)}</h1>`;
        if (line.startsWith("## ")) return `<h2 class="text-2xl font-bold mb-3">${line.slice(3)}</h2>`;
        if (line.startsWith("### ")) return `<h3 class="text-xl font-bold mb-2">${line.slice(4)}</h3>`;
        if (line.startsWith("- ")) return `<li class="ml-4">${line.slice(2)}</li>`;
        if (line.startsWith("**") && line.endsWith("**")) {
          return `<p class="font-bold mb-2">${line.slice(2, -2)}</p>`;
        }
        if (line.trim() === "") return "<br />";
        return `<p class="mb-2">${line}</p>`;
      })
      .join("");
  };

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full">
        <AppSidebar />
        <div className="flex-1">
          <header className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
            <div className="flex h-16 items-center justify-between px-6">
              <div className="flex items-center gap-4">
                <SidebarTrigger />
                <div>
                  <h1 className="text-2xl font-bold">Content Management</h1>
                  <p className="text-xs text-muted-foreground">
                    Last updated: {lastUpdate.toLocaleTimeString()}
                  </p>
                </div>
              </div>
              <Badge variant="outline" className="gap-1">
                <Circle className="h-2 w-2 fill-green-500 text-green-500 animate-pulse" />
                Live Updates
              </Badge>
            </div>
          </header>

          <div className="p-6 space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Share2 className="h-5 w-5" />
                  Expo Landing Page Footer
                </CardTitle>
                <CardDescription>
                  Edit the footer text, navigation links, and social-media links displayed on the Expo web landing page.
                  For link lists, enter one item per line as Label | URL or path. Social links use Icon | Label | https URL.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSaveFooter} className="space-y-5">
                  <div className="space-y-2">
                    <Label htmlFor="footer-brand-blurb">Brand description</Label>
                    <Textarea
                      id="footer-brand-blurb"
                      value={footerForm.brandBlurb}
                      onChange={(event) => setFooterForm({ ...footerForm, brandBlurb: event.target.value })}
                      rows={3}
                      required
                    />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {([
                      ["companyTitle", "Company column heading"],
                      ["serviceTitle", "Services column heading"],
                      ["legalTitle", "Legal column heading"],
                      ["connectTitle", "Connect column heading"],
                    ] as const).map(([field, label]) => (
                      <div key={field} className="space-y-2">
                        <Label htmlFor={`footer-${field}`}>{label}</Label>
                        <Input
                          id={`footer-${field}`}
                          value={footerForm[field]}
                          onChange={(event) => setFooterForm({ ...footerForm, [field]: event.target.value })}
                          required
                        />
                      </div>
                    ))}
                  </div>
                  <div className="grid gap-5 md:grid-cols-3">
                    {([
                      ["companyLinks", "Company links"],
                      ["serviceLinks", "Service links"],
                      ["legalLinks", "Legal links"],
                    ] as const).map(([field, label]) => (
                      <div key={field} className="space-y-2">
                        <Label htmlFor={`footer-${field}`}>{label}</Label>
                        <Textarea
                          id={`footer-${field}`}
                          value={footerForm[field]}
                          onChange={(event) => setFooterForm({ ...footerForm, [field]: event.target.value })}
                          rows={7}
                          placeholder={"About Netpay | /about\nContact | /contact"}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="grid gap-5 md:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="footer-social-links">Social media links</Label>
                      <Textarea
                        id="footer-social-links"
                        value={footerForm.socialLinks}
                        onChange={(event) => setFooterForm({ ...footerForm, socialLinks: event.target.value })}
                        rows={6}
                        placeholder={"x | X | https://x.com/your-account\ninstagram | Instagram | https://instagram.com/your-account"}
                      />
                      <p className="text-xs text-muted-foreground">
                        Supported icons: x, instagram, facebook, whatsapp, youtube
                      </p>
                    </div>
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <Label htmlFor="footer-email">Contact email</Label>
                        <Input
                          id="footer-email"
                          type="email"
                          value={footerForm.contactEmail}
                          onChange={(event) => setFooterForm({ ...footerForm, contactEmail: event.target.value })}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="footer-cac">Company registration note</Label>
                        <Input
                          id="footer-cac"
                          value={footerForm.cacNote}
                          onChange={(event) => setFooterForm({ ...footerForm, cacNote: event.target.value })}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="footer-copyright">Copyright text</Label>
                        <Input
                          id="footer-copyright"
                          value={footerForm.copyright}
                          onChange={(event) => setFooterForm({ ...footerForm, copyright: event.target.value })}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="footer-registration">Registration text</Label>
                        <Input
                          id="footer-registration"
                          value={footerForm.registration}
                          onChange={(event) => setFooterForm({ ...footerForm, registration: event.target.value })}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <Button type="submit" disabled={isSavingFooter} className="gap-2">
                      <Save className="h-4 w-4" />
                      {isSavingFooter ? "Saving footer..." : "Save footer content"}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold">Content Pages</h2>
                <p className="text-sm text-muted-foreground">
                  Manage terms, privacy policy, and other content pages
                </p>
              </div>
              <Button
                onClick={handleSyncMobileContent}
                disabled={isSyncing}
                variant="outline"
                className="gap-2"
              >
                <Download className="h-4 w-4" />
                {isSyncing ? "Syncing..." : "Sync from Mobile App"}
              </Button>
            </div>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {pages.map((page) => (
                <Card key={page.id}>
                  <CardHeader>
                    <div className="flex items-start justify-between">
                      <div className="space-y-1">
                        <CardTitle className="flex items-center gap-2">
                          <FileText className="h-5 w-5" />
                          {getPageTypeLabel(page.page_type)}
                        </CardTitle>
                        <CardDescription>{page.meta_description}</CardDescription>
                      </div>
                      <Badge variant={page.is_published ? "default" : "secondary"}>
                        {page.is_published ? "Published" : "Draft"}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Clock className="h-4 w-4" />
                      {new Date(page.updated_at).toLocaleString()}
                    </div>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handlePreview(page)}
                        className="flex-1"
                      >
                        <Eye className="h-4 w-4 mr-1" />
                        Preview
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => handleEdit(page)}
                        className="flex-1"
                      >
                        <FileText className="h-4 w-4 mr-1" />
                        Edit
                      </Button>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t">
                      <Label htmlFor={`publish-${page.id}`} className="text-sm">
                        Published
                      </Label>
                      <Switch
                        id={`publish-${page.id}`}
                        checked={page.is_published}
                        onCheckedChange={() => handleTogglePublish(page.id, page.is_published)}
                      />
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Edit Dialog */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Edit {selectedPage && getPageTypeLabel(selectedPage.page_type)}
            </DialogTitle>
            <DialogDescription>
              Update the content and settings for this page
            </DialogDescription>
          </DialogHeader>

          {selectedPage && (
            <form onSubmit={handleSave} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="title">Page Title</Label>
                <Input
                  id="title"
                  name="title"
                  defaultValue={selectedPage.title}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="meta_description">Meta Description</Label>
                <Input
                  id="meta_description"
                  name="meta_description"
                  defaultValue={selectedPage.meta_description || ""}
                  placeholder="Brief description for SEO"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="content">Content (Markdown supported)</Label>
                <Textarea
                  id="content"
                  name="content"
                  defaultValue={selectedPage.content}
                  rows={20}
                  className="font-mono text-sm"
                  required
                />
                <p className="text-xs text-muted-foreground">
                  Use # for headings, ## for subheadings, - for lists, **text** for bold
                </p>
              </div>

              <div className="flex items-center gap-2">
                <Switch
                  id="is_published"
                  name="is_published"
                  defaultChecked={selectedPage.is_published}
                  value="true"
                />
                <Label htmlFor="is_published">Published</Label>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsEditDialogOpen(false)}
                  disabled={isSaving}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={isSaving}>
                  {isSaving ? (
                    <>
                      <Save className="h-4 w-4 mr-2 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4 mr-2" />
                      Save Changes
                    </>
                  )}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Preview Dialog */}
      <Dialog open={isPreviewDialogOpen} onOpenChange={setIsPreviewDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {selectedPage && selectedPage.title}
            </DialogTitle>
          </DialogHeader>

          {selectedPage && (
            <div
              className="prose prose-sm max-w-none"
              dangerouslySetInnerHTML={{ __html: renderMarkdown(selectedPage.content) }}
            />
          )}

          <DialogFooter>
            <Button onClick={() => setIsPreviewDialogOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SidebarProvider>
  );
}
