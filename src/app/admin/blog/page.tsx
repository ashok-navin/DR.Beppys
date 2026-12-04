"use client";

import React, { useState, useEffect } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { BlogPost, BlogCategory, Product } from "@/types";
import {
  Plus,
  Edit2,
  Trash2,
  Eye,
  BookOpen,
  Save,
  X,
  Upload,
  CheckCircle,
  Loader2,
  Globe,
  EyeOff,
} from "lucide-react";

export default function AdminBlogPage() {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [categories, setCategories] = useState<BlogCategory[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [toast, setToast] = useState("");
  const [newCatName, setNewCatName] = useState("");

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<BlogPost | null>(null);
  const [form, setForm] = useState({
    title: "",
    slug: "",
    excerpt: "",
    content: "",
    featuredImage: "/images/drbeepys/brand-story-banner.jpg",
    author: "Dr Beppy's Editorial",
    status: "draft" as "draft" | "published",
    categoryId: "",
    categoryName: "",
    tagsText: "",
    relatedProductIds: [] as string[],
    metaTitle: "",
    metaDescription: "",
  });

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const [pRes, cRes, prodRes] = await Promise.all([
        fetch("/api/blog"),
        fetch("/api/blog/categories"),
        fetch("/api/products"),
      ]);
      const pData = await pRes.json();
      const cData = await cRes.json();
      const prodData = await prodRes.json();
      if (pData.success) setPosts(pData.posts || []);
      if (cData.success) setCategories(cData.categories || []);
      if (prodData.success) setProducts(prodData.products || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const openNew = () => {
    setEditing(null);
    setForm({
      title: "",
      slug: "",
      excerpt: "",
      content: "",
      featuredImage: "/images/drbeepys/brand-story-banner.jpg",
      author: "Dr Beppy's Editorial",
      status: "draft",
      categoryId: categories[0]?.id || "",
      categoryName: categories[0]?.name || "",
      tagsText: "",
      relatedProductIds: [],
      metaTitle: "",
      metaDescription: "",
    });
    setIsModalOpen(true);
  };

  const openEdit = (post: BlogPost) => {
    setEditing(post);
    setForm({
      title: post.title,
      slug: post.slug,
      excerpt: post.excerpt || "",
      content: post.content || "",
      featuredImage: post.featuredImage || "/images/drbeepys/brand-story-banner.jpg",
      author: post.author || "Dr Beppy's Editorial",
      status: post.status,
      categoryId: post.categoryId || "",
      categoryName: post.categoryName || "",
      tagsText: (post.tags || []).join(", "),
      relatedProductIds: post.relatedProductIds || [],
      metaTitle: post.metaTitle || post.title,
      metaDescription: post.metaDescription || post.excerpt || "",
    });
    setIsModalOpen(true);
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (data.success && data.url) {
        setForm((prev) => ({ ...prev, featuredImage: data.url }));
      }
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleSave = async () => {
    if (!form.title.trim()) {
      alert("Post title is required.");
      return;
    }
    setSaving(true);
    try {
      const selectedCat = categories.find((c) => c.id === form.categoryId);
      const payload = {
        ...(editing ? { id: editing.id } : {}),
        title: form.title.trim(),
        slug:
          form.slug.trim() ||
          form.title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, ""),
        excerpt: form.excerpt.trim(),
        content: form.content,
        featuredImage: form.featuredImage,
        author: form.author.trim() || "Dr Beppy's Editorial",
        status: form.status,
        categoryId: form.categoryId || undefined,
        categoryName: selectedCat?.name || form.categoryName || undefined,
        tags: form.tagsText
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        relatedProductIds: form.relatedProductIds,
        metaTitle: form.metaTitle.trim() || form.title.trim(),
        metaDescription: form.metaDescription.trim() || form.excerpt.trim(),
      };

      const res = await fetch("/api/blog", {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to save post");
      await loadAll();
      setIsModalOpen(false);
      showToast(editing ? "Blog post updated!" : "Blog post created!");
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const togglePublish = async (post: BlogPost) => {
    const nextStatus = post.status === "published" ? "draft" : "published";
    const res = await fetch("/api/blog", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: post.id, status: nextStatus }),
    });
    if (res.ok) {
      await loadAll();
      showToast(nextStatus === "published" ? "Post published!" : "Moved to drafts.");
    }
  };

  const handleDelete = async (post: BlogPost) => {
    if (!confirm(`Delete blog post "${post.title}"?`)) return;
    const res = await fetch(`/api/blog?id=${encodeURIComponent(post.id)}`, { method: "DELETE" });
    if (res.ok) {
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
      showToast("Post deleted.");
    }
  };

  const handleAddCategory = async () => {
    if (!newCatName.trim()) return;
    const res = await fetch("/api/blog/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newCatName.trim() }),
    });
    if (res.ok) {
      setNewCatName("");
      await loadAll();
      showToast("Blog category added.");
    }
  };

  return (
    <AdminShell title="Blog & Marketing">
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#1E1916] text-white px-5 py-3 rounded-2xl shadow-xl flex items-center gap-2 text-sm border border-[#C59B27]/40">
          <CheckCircle className="w-4 h-4 text-[#C59B27]" />
          <span>{toast}</span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl font-bold text-[#1E1916]">Blog &amp; Marketing CMS</h1>
          <p className="text-sm text-[#66584E]">
            Manage articles under the Marketing → Blog dropdown, tags, SEO, and linked products.
          </p>
        </div>
        <button
          onClick={openNew}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#B81D24] hover:bg-[#96141A] text-white text-sm font-semibold shadow-sm cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>New Article</span>
        </button>
      </div>

      {/* Blog Categories Bar */}
      <div className="bg-white rounded-2xl border border-[#E8E1D3] p-4 mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-[#66584E] mr-1">
            Blog Categories:
          </span>
          {categories.map((c) => (
            <span
              key={c.id}
              className="px-3 py-1 rounded-full bg-[#FAF8F4] border border-[#E8E1D3] text-xs font-semibold text-[#1E1916]"
            >
              {c.name}
            </span>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder="New category..."
            className="px-3 py-1.5 text-xs rounded-lg border border-[#E8E1D3] bg-[#FAF8F4]"
          />
          <button
            onClick={handleAddCategory}
            className="px-3 py-1.5 rounded-lg bg-[#1E1916] text-white text-xs font-semibold cursor-pointer"
          >
            Add
          </button>
        </div>
      </div>

      {/* Posts Table */}
      <div className="bg-white rounded-2xl border border-[#E8E1D3] shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-[#66584E] flex flex-col items-center gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-[#B81D24]" />
            <span className="text-sm">Loading blog articles...</span>
          </div>
        ) : posts.length === 0 ? (
          <div className="p-12 text-center text-[#66584E]">
            <BookOpen className="w-10 h-10 mx-auto mb-2 text-[#C59B27]" />
            <p className="font-semibold text-[#1E1916]">No blog posts yet</p>
            <button
              onClick={openNew}
              className="mt-3 px-4 py-2 rounded-xl bg-[#B81D24] text-white text-xs font-semibold cursor-pointer"
            >
              Create First Article
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#F4F0E7] bg-[#FAF8F4] text-xs text-[#66584E] uppercase">
                  <th className="text-left px-4 py-3">Article</th>
                  <th className="text-left px-4 py-3">Category</th>
                  <th className="text-left px-4 py-3">Status</th>
                  <th className="text-center px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F0E7]">
                {posts.map((post) => (
                  <tr key={post.id} className="hover:bg-[#FAF8F4]/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <img
                          src={post.featuredImage || "/images/drbeepys/brand-story-banner.jpg"}
                          alt={post.title}
                          className="w-12 h-9 rounded-lg object-cover border border-[#E8E1D3]"
                        />
                        <div>
                          <p className="font-semibold text-[#1E1916]">{post.title}</p>
                          <p className="text-[11px] text-[#66584E] font-mono">/blog/{post.slug}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#66584E]">{post.categoryName || "—"}</td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => togglePublish(post)}
                        className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full font-semibold cursor-pointer ${
                          post.status === "published"
                            ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                            : "bg-amber-50 text-amber-800 border border-amber-200"
                        }`}
                      >
                        {post.status === "published" ? (
                          <Globe className="w-3 h-3" />
                        ) : (
                          <EyeOff className="w-3 h-3" />
                        )}
                        {post.status === "published" ? "Published" : "Draft"}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-1.5">
                        <a
                          href={`/blog/${post.slug}`}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1.5 rounded-lg hover:bg-[#FAF8F4] text-[#66584E]"
                          title="View Post"
                        >
                          <Eye className="w-4 h-4" />
                        </a>
                        <button
                          onClick={() => openEdit(post)}
                          className="p-1.5 rounded-lg hover:bg-[#FDF2F2] text-[#66584E] hover:text-[#B81D24] cursor-pointer"
                          title="Edit"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(post)}
                          className="p-1.5 rounded-lg hover:bg-red-50 text-[#66584E] hover:text-red-600 cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-[#E8E1D3]">
            <div className="px-6 py-4 border-b border-[#E8E1D3] flex items-center justify-between bg-[#FAF8F4]">
              <h3 className="font-bold text-[#1E1916]">
                {editing ? "Edit Blog Article" : "New Blog Article"}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[#E8E1D3]/40 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#1E1916] mb-1">Title *</label>
                  <input
                    type="text"
                    value={form.title}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm((p) => ({
                        ...p,
                        title: val,
                        slug: editing
                          ? p.slug
                          : val.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
                      }));
                    }}
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E8E1D3] bg-[#FAF8F4]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#1E1916] mb-1">URL Slug</label>
                  <input
                    type="text"
                    value={form.slug}
                    onChange={(e) => setForm({ ...form, slug: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#1E1916] mb-1">Category</label>
                  <select
                    value={form.categoryId}
                    onChange={(e) => {
                      const c = categories.find((x) => x.id === e.target.value);
                      setForm({ ...form, categoryId: e.target.value, categoryName: c?.name || "" });
                    }}
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E8E1D3] bg-[#FAF8F4]"
                  >
                    <option value="">Uncategorized</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#1E1916] mb-1">Publish Status</label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({ ...form, status: e.target.value as "draft" | "published" })
                    }
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E8E1D3] bg-[#FAF8F4]"
                  >
                    <option value="draft">Draft</option>
                    <option value="published">Published</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1E1916] mb-1">Featured Image</label>
                <div className="flex items-center gap-3">
                  <img
                    src={form.featuredImage}
                    alt="Preview"
                    className="w-20 h-14 rounded-xl object-cover border border-[#E8E1D3]"
                  />
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E8E1D3] text-xs font-semibold cursor-pointer hover:bg-[#FAF8F4]">
                    <Upload className="w-3.5 h-3.5 text-[#B81D24]" />
                    <span>{uploading ? "Uploading..." : "Upload Image"}</span>
                    <input type="file" accept="image/*" onChange={handleUpload} className="hidden" />
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1E1916] mb-1">Excerpt</label>
                <textarea
                  rows={2}
                  value={form.excerpt}
                  onChange={(e) => setForm({ ...form, excerpt: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1E1916] mb-1">Article Content</label>
                <textarea
                  rows={6}
                  value={form.content}
                  onChange={(e) => setForm({ ...form, content: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E8E1D3] bg-[#FAF8F4]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#1E1916] mb-1">
                    Tags (comma separated)
                  </label>
                  <input
                    type="text"
                    value={form.tagsText}
                    onChange={(e) => setForm({ ...form, tagsText: e.target.value })}
                    placeholder="neem wood, bamboo, care guide"
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E8E1D3] bg-[#FAF8F4]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#1E1916] mb-1">SEO Title</label>
                  <input
                    type="text"
                    value={form.metaTitle}
                    onChange={(e) => setForm({ ...form, metaTitle: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E8E1D3] bg-[#FAF8F4]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1E1916] mb-1.5">
                  Related Products
                </label>
                <div className="flex flex-wrap gap-2">
                  {products.map((p) => {
                    const checked = form.relatedProductIds.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            relatedProductIds: checked
                              ? prev.relatedProductIds.filter((id) => id !== p.id)
                              : [...prev.relatedProductIds, p.id],
                          }))
                        }
                        className={`px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer ${
                          checked
                            ? "bg-[#B81D24] text-white border-[#B81D24]"
                            : "bg-[#FAF8F4] text-[#66584E] border-[#E8E1D3]"
                        }`}
                      >
                        {p.displayName || p.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-[#FAF8F4] border-t border-[#E8E1D3] flex justify-end gap-2">
              <button
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-[#E8E1D3] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-[#B81D24] hover:bg-[#96141A] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? "Saving..." : "Save Article"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}

