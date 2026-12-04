"use client";
import React, { useState, useEffect } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import Link from "next/link";
import {
  Plus,
  Edit2,
  Trash2,
  Eye,
  Search,
  Loader2,
  RefreshCw,
  X,
  Save,
  Upload,
  ExternalLink,
  Globe,
  EyeOff,
  ArrowUp,
  ArrowDown,
  FolderTree,
  Lock,
} from "lucide-react";
import { Category } from "@/types";
import { ConfirmDialog } from "../products/_components/ConfirmDialog";
import { AdminToast, useAdminToast } from "../products/_components/AdminToast";

export default function AdminCategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All Status");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const { toast, show: notify, dismiss: dismissToast } = useAdminToast();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [categoryForm, setCategoryForm] = useState({
    name: "",
    slug: "",
    image: "/images/drbeepys/cat-daily-essentials.jpg",
    bannerImage: "/images/drbeepys/cat-daily-essentials.jpg",
    description: "",
    status: "Published" as "Published" | "Unpublished" | "Archived",
    parentId: "" as string,
    collectionLabel: "",
    displayOrder: 0,
    menuVisible: true,
    seoTitle: "",
    seoDescription: "",
  });
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [previewCategory, setPreviewCategory] = useState<Category | null>(null);

  const fetchCategories = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/categories");
      const data = await res.json();
      if (data.success && Array.isArray(data.categories)) {
        setCategories(data.categories);
      }
    } catch (err) {
      console.error("Failed to load categories:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  const showToast = (msg: string, tone: "success" | "error" | "info" = "success") => notify(msg, tone);

  const handleOpenAdd = () => {
    setEditingCategory(null);
    setCategoryForm({
      name: "",
      slug: "",
      image: "/images/drbeepys/cat-daily-essentials.jpg",
      bannerImage: "/images/drbeepys/cat-daily-essentials.jpg",
      description: "",
      status: "Published",
      parentId: "",
      collectionLabel: "",
      displayOrder: categories.length + 1,
      menuVisible: true,
      seoTitle: "",
      seoDescription: "",
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (c: Category) => {
    setEditingCategory(c);
    setCategoryForm({
      name: c.name,
      slug: c.slug,
      image: c.image || "/images/drbeepys/cat-daily-essentials.jpg",
      bannerImage: c.bannerImage || c.image || "/images/drbeepys/cat-daily-essentials.jpg",
      description: c.description || "",
      status:
        c.status === "Unpublished"
          ? "Unpublished"
          : c.status === "Archived"
          ? "Archived"
          : "Published",
      parentId: c.parentId || "",
      collectionLabel: c.collectionLabel || "",
      displayOrder: c.displayOrder ?? 0,
      menuVisible: c.menuVisible !== false,
      seoTitle: c.seoTitle || "",
      seoDescription: c.seoDescription || "",
    });
    setIsModalOpen(true);
  };

  const handleNameChange = (val: string) => {
    const slug = val
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    setCategoryForm((prev) => ({
      ...prev,
      name: val,
      slug: !editingCategory || prev.slug === "" ? slug : prev.slug,
    }));
  };

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    field: "image" | "bannerImage"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = await res.json();
      if (data.success && data.url) {
        setCategoryForm((prev) => ({ ...prev, [field]: data.url }));
      } else {
        showToast("Upload failed: " + (data.error || "Unknown error"), "error");
      }
    } finally {
      setUploadingImage(false);
      e.target.value = "";
    }
  };

  const handleSaveCategory = async () => {
    if (!categoryForm.name.trim()) {
      showToast("Please enter a category name.", "error");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...(editingCategory ? { id: editingCategory.id } : {}),
        ...categoryForm,
        parentId: categoryForm.parentId || null,
      };
      const res = await fetch("/api/categories", {
        method: editingCategory ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to save");
      await fetchCategories();
      setIsModalOpen(false);
      showToast(`"${data.category.name}" saved successfully!`);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Failed to save category", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (c: Category) => {
    const nextStatus = c.status === "Published" ? "Unpublished" : "Published";
    const res = await fetch("/api/categories", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: c.id, status: nextStatus }),
    });
    if (res.ok) {
      await fetchCategories();
      showToast(`"${c.name}" marked ${nextStatus}.`);
    } else {
      const data = await res.json().catch(() => ({}));
      showToast(data.error || `Could not change the status of "${c.name}".`, "error");
    }
  };

  const handleMoveOrder = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= categories.length) return;
    const current = categories[index];
    const swapWith = categories[targetIdx];

    await Promise.all([
      fetch("/api/categories", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: current.id, displayOrder: targetIdx + 1 }),
      }),
      fetch("/api/categories", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: swapWith.id, displayOrder: index + 1 }),
      }),
    ]);
    await fetchCategories();
    showToast("Category order updated.");
  };

  const handleDeleteCategory = async (id: string, name: string) => {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/categories?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setCategories((prev) => prev.filter((c) => c.id !== id));
        showToast(`"${name}" deleted.`);
      } else {
        showToast(data.error || "Cannot delete category.", "error");
      }
    } catch {
      showToast("Could not delete the category. Check your connection and try again.", "error");
    } finally {
      setDeletingId(null);
      setDeleteTarget(null);
    }
  };

  const filtered = categories.filter((c) => {
    const matchesSearch =
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.slug.toLowerCase().includes(search.toLowerCase());
    const currentStatus = c.status || "Published";
    const matchesStatus = statusFilter === "All Status" || currentStatus === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const parentOptions = categories.filter((c) => !c.parentId && c.id !== editingCategory?.id);

  return (
    <AdminShell title="Categories">
      <AdminToast toast={toast} onDismiss={dismissToast} />
      <ConfirmDialog
        open={deleteTarget !== null}
        tone="danger"
        title={`Delete category "${deleteTarget?.name ?? ""}"?`}
        description="The category is removed from the shop menu and its category page. This cannot be undone."
        confirmLabel="Delete category"
        busy={Boolean(deleteTarget && deletingId === deleteTarget.id)}
        onConfirm={() => deleteTarget && handleDeleteCategory(deleteTarget.id, deleteTarget.name)}
        onCancel={() => setDeleteTarget(null)}
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl font-bold text-[#1E1916]">Categories &amp; Subcollections</h1>
          <p className="text-sm text-[#66584E]">
            Manage parent categories, subcategories, display order, banners, and SEO dynamically.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={fetchCategories}
            title="Refresh"
            className="p-2.5 rounded-xl border border-[#E8E1D3] bg-white hover:bg-[#FAF8F4] text-[#66584E] cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-[#B81D24]" : ""}`} />
          </button>
          <button
            onClick={handleOpenAdd}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#B81D24] hover:bg-[#96141A] text-white text-sm font-semibold shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add Category
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#66584E]" />
          <input
            type="text"
            placeholder="Search categories..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-sm rounded-lg border border-[#E8E1D3] bg-white focus:outline-none focus:border-[#B81D24]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-sm rounded-lg border border-[#E8E1D3] bg-white text-[#66584E]"
        >
          <option>All Status</option>
          <option>Published</option>
          <option>Unpublished</option>
          <option>Archived</option>
        </select>
      </div>

      <div className="bg-white rounded-2xl border border-[#E8E1D3] shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-[#66584E] flex flex-col items-center gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-[#B81D24]" />
            <span className="text-sm">Loading categories...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center text-[#66584E]">
            <FolderTree className="w-10 h-10 text-[#C59B27] mx-auto mb-2" />
            <p className="font-semibold text-[#1E1916]">No categories found</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#F4F0E7] bg-[#FAF8F4] text-xs text-[#66584E] uppercase">
                  <th className="text-left px-4 py-3">Order</th>
                  <th className="text-left px-4 py-3">Category</th>
                  <th className="text-left px-4 py-3">Hierarchy</th>
                  <th className="text-right px-4 py-3">Products</th>
                  <th className="text-left px-4 py-3">Status</th>
                  <th className="text-center px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F0E7]">
                {filtered.map((c, idx) => {
                  const status = c.status || "Published";
                  const parent = c.parentId
                    ? categories.find((p) => p.id === c.parentId)
                    : null;
                  return (
                    <tr key={c.id} className="hover:bg-[#FAF8F4]/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleMoveOrder(idx, -1)}
                            disabled={idx === 0}
                            className="p-1 rounded hover:bg-[#F4F0E7] disabled:opacity-30 cursor-pointer"
                            title="Move Up"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveOrder(idx, 1)}
                            disabled={idx === filtered.length - 1}
                            className="p-1 rounded hover:bg-[#F4F0E7] disabled:opacity-30 cursor-pointer"
                            title="Move Down"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {c.image?.startsWith("atelier:") ? (
                            <div className="w-10 h-10 rounded-lg bg-[#1E1916] border border-[#C59B27]/40 flex items-center justify-center text-[#E8D399] shrink-0">
                              <FolderTree className="w-4 h-4" />
                            </div>
                          ) : (
                            <img
                              src={c.image || "/images/drbeepys/cat-daily-essentials.jpg"}
                              alt={c.name}
                              className="w-10 h-10 rounded-lg object-cover border border-[#E8E1D3]"
                            />
                          )}
                          <div>
                            <p className="font-semibold text-[#1E1916]">{c.name}</p>
                            <p className="text-[11px] font-mono text-[#66584E]">/{c.slug}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#66584E]">
                        {parent ? (
                          <span className="px-2 py-0.5 rounded bg-[#FBF7EA] border border-[#C59B27]/30 text-[#9E7B1B] font-semibold">
                            Sub of {parent.name}
                          </span>
                        ) : (
                          <span>Parent Category</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className="font-semibold text-[#1E1916] bg-[#FAF8F4] border border-[#E8E1D3] px-2 py-0.5 rounded-md text-xs">
                          {c.itemCount || 0}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => handleToggleStatus(c)}
                          className={`text-xs px-2.5 py-1 rounded-full font-semibold cursor-pointer ${
                            status === "Published"
                              ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                              : "bg-amber-100 text-amber-800 border border-amber-200"
                          }`}
                        >
                          {status}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => setPreviewCategory(c)}
                            className="p-1.5 rounded-lg hover:bg-[#FAF8F4] text-[#66584E] cursor-pointer"
                            title="Preview"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleOpenEdit(c)}
                            className="p-1.5 rounded-lg hover:bg-[#FDF2F2] text-[#66584E] hover:text-[#B81D24] cursor-pointer"
                            title="Edit"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setDeleteTarget({ id: c.id, name: c.name })}
                            disabled={deletingId === c.id}
                            className="p-1.5 rounded-lg hover:bg-red-50 text-[#66584E] hover:text-red-600 cursor-pointer"
                            title="Delete"
                          >
                            {deletingId === c.id ? (
                              <Loader2 className="w-4 h-4 animate-spin text-red-500" />
                            ) : (
                              <Trash2 className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full overflow-hidden shadow-2xl border border-[#E8E1D3] flex flex-col max-h-[92vh]">
            <div className="px-6 py-4 border-b border-[#E8E1D3] flex items-center justify-between bg-[#FAF8F4]">
              <h3 className="font-bold text-[#1E1916]">
                {editingCategory ? "Edit Category" : "Add New Category"}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-xl hover:bg-[#E8E1D3]/40 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#1E1916] mb-1">
                    Category Name *
                  </label>
                  <input
                    type="text"
                    value={categoryForm.name}
                    onChange={(e) => handleNameChange(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E8E1D3] bg-[#FAF8F4]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#1E1916] mb-1">
                    Slug
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={categoryForm.slug}
                      onChange={(e) => setCategoryForm({ ...categoryForm, slug: e.target.value })}
                      className="w-full pl-8 pr-3 py-2 text-sm rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] font-mono"
                    />
                    <Lock className="w-3.5 h-3.5 text-[#66584E] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#1E1916] mb-1">
                    Parent Category (Optional)
                  </label>
                  <select
                    value={categoryForm.parentId}
                    onChange={(e) => setCategoryForm({ ...categoryForm, parentId: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E8E1D3] bg-[#FAF8F4]"
                  >
                    <option value="">None (Top-Level Category)</option>
                    {parentOptions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#1E1916] mb-1">
                    Display Order
                  </label>
                  <input
                    type="number"
                    value={categoryForm.displayOrder}
                    onChange={(e) =>
                      setCategoryForm({ ...categoryForm, displayOrder: Number(e.target.value) })
                    }
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E8E1D3] bg-[#FAF8F4]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1E1916] mb-1">
                  Category Image &amp; Banner
                </label>
                <div className="flex items-center gap-4">
                  <img
                    src={categoryForm.image}
                    alt="Preview"
                    className="w-16 h-16 rounded-xl object-cover border border-[#E8E1D3]"
                  />
                  <div className="flex-1 space-y-2">
                    <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[#E8E1D3] text-xs font-semibold cursor-pointer hover:bg-[#FAF8F4]">
                      <Upload className="w-3.5 h-3.5 text-[#B81D24]" />
                      <span>{uploadingImage ? "Uploading..." : "Upload Card Image"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleImageUpload(e, "image")}
                        className="hidden"
                      />
                    </label>
                    <label className="ml-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[#E8E1D3] text-xs font-semibold cursor-pointer hover:bg-[#FAF8F4]">
                      <Upload className="w-3.5 h-3.5 text-[#9E7B1B]" />
                      <span>Upload Banner</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleImageUpload(e, "bannerImage")}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1E1916] mb-1">Description</label>
                <textarea
                  rows={2}
                  value={categoryForm.description}
                  onChange={(e) => setCategoryForm({ ...categoryForm, description: e.target.value })}
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#1E1916] mb-1">SEO Title</label>
                  <input
                    type="text"
                    value={categoryForm.seoTitle}
                    onChange={(e) => setCategoryForm({ ...categoryForm, seoTitle: e.target.value })}
                    className="w-full px-3.5 py-2 text-xs rounded-xl border border-[#E8E1D3] bg-[#FAF8F4]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#1E1916] mb-1">
                    SEO Description
                  </label>
                  <input
                    type="text"
                    value={categoryForm.seoDescription}
                    onChange={(e) =>
                      setCategoryForm({ ...categoryForm, seoDescription: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-xs rounded-xl border border-[#E8E1D3] bg-[#FAF8F4]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#1E1916] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={categoryForm.menuVisible}
                    onChange={(e) =>
                      setCategoryForm({ ...categoryForm, menuVisible: e.target.checked })
                    }
                  />
                  <span>Show in Shop Mega-Menu</span>
                </label>

                <div className="flex gap-1 bg-[#FAF8F4] p-1 rounded-xl border border-[#E8E1D3]">
                  {(["Published", "Unpublished", "Archived"] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setCategoryForm({ ...categoryForm, status: st })}
                      className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                        categoryForm.status === st
                          ? "bg-[#B81D24] text-white"
                          : "text-[#66584E]"
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-[#FAF8F4] border-t border-[#E8E1D3] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-[#E8E1D3] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveCategory}
                disabled={saving || uploadingImage}
                className="px-5 py-2 rounded-xl bg-[#B81D24] hover:bg-[#96141A] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? "Saving..." : "Save Category"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {previewCategory && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full overflow-hidden shadow-2xl border border-[#E8E1D3]">
            <div className="relative h-44 bg-[#FAF8F4]">
              <img
                src={previewCategory.bannerImage || previewCategory.image}
                alt={previewCategory.name}
                className="w-full h-full object-cover"
              />
              <button
                onClick={() => setPreviewCategory(null)}
                className="absolute top-3 right-3 p-1.5 rounded-full bg-black/50 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-2">
              <h2 className="text-xl font-bold text-[#1E1916]">{previewCategory.name}</h2>
              <p className="text-xs font-mono text-[#66584E]">/category/{previewCategory.slug}</p>
              <p className="text-xs text-[#66584E]">{previewCategory.description}</p>
            </div>
            <div className="px-6 py-3 bg-[#FAF8F4] border-t border-[#E8E1D3] flex justify-between items-center">
              <Link
                href={`/category/${previewCategory.slug}`}
                target="_blank"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#B81D24]"
              >
                <ExternalLink className="w-3.5 h-3.5" /> View Live
              </Link>
              <button
                onClick={() => setPreviewCategory(null)}
                className="px-4 py-1.5 rounded-xl bg-[#1E1916] text-white text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
