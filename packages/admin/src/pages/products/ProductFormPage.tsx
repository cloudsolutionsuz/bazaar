import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as productsApi from "../../api/products";
import * as categoriesApi from "../../api/categories";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { VariantsManager } from "./VariantsManager";
import { ImagesManager } from "./ImagesManager";
import { NewVariantsTable, type VariantDraft } from "./NewVariantsTable";
import { NumberInput } from "../../components/ui/NumberInput";
import type { ProductStatus } from "../../types/api";

const MIN_PACK_SIZE = 2;

export function ProductFormPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { id } = useParams<{ id: string }>();
  const isNew = !id || id === "new";

  const productQuery = useQuery({
    queryKey: ["product", id],
    queryFn: () => productsApi.getProduct(id as string),
    enabled: !isNew,
  });
  const categoriesQuery = useQuery({ queryKey: ["categories"], queryFn: categoriesApi.listCategories });

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [descriptionRu, setDescriptionRu] = useState("");
  const [descriptionUz, setDescriptionUz] = useState("");
  const [descriptionTab, setDescriptionTab] = useState<"default" | "ru" | "uz">("default");
  const [price, setPrice] = useState("");
  const [discountPercent, setDiscountPercent] = useState("");
  const [minOrderQuantity, setMinOrderQuantity] = useState("");
  const [piecesPerBlock, setPiecesPerBlock] = useState("");
  const [piecesPerBox, setPiecesPerBox] = useState("");
  const [packError, setPackError] = useState(false);
  const [brand, setBrand] = useState("");
  const [color, setColor] = useState("");
  const [code, setCode] = useState("");
  const [currency, setCurrency] = useState("UZS");
  const [categoryId, setCategoryId] = useState("");
  const [status, setStatus] = useState<ProductStatus>("ACTIVE");
  const [newVariantDrafts, setNewVariantDrafts] = useState<VariantDraft[]>([]);
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    const product = productQuery.data?.product;
    if (product) {
      setName(product.name);
      setDescription(product.description ?? "");
      setDescriptionRu(product.descriptionRu ?? "");
      setDescriptionUz(product.descriptionUz ?? "");
      setPrice(String(product.price));
      setDiscountPercent(product.discountPercent ? String(product.discountPercent) : "");
      setMinOrderQuantity(product.minOrderQuantity ? String(product.minOrderQuantity) : "");
      setPiecesPerBlock(product.piecesPerBlock ? String(product.piecesPerBlock) : "");
      setPiecesPerBox(product.piecesPerBox ? String(product.piecesPerBox) : "");
      setBrand(product.brand ?? "");
      setColor(product.color ?? "");
      setCode(product.code ?? "");
      setCurrency(product.currency);
      setCategoryId(product.categoryId ?? "");
      setStatus(product.status);
    }
  }, [productQuery.data]);

  useEffect(() => {
    if (!justSaved) return;
    const timer = setTimeout(() => setJustSaved(false), 2000);
    return () => clearTimeout(timer);
  }, [justSaved]);

  const createMutation = useMutation({
    mutationFn: productsApi.createProduct,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      setJustSaved(true);
      navigate(`/products/${data.product.id}`, { replace: true });
    },
  });

  const updateMutation = useMutation({
    mutationFn: (input: productsApi.UpdateProductInput) => productsApi.updateProduct(id as string, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["product", id] });
      setJustSaved(true);
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    // A pack holds at least 2 pieces - "1" would just be a piece.
    const packSizes = [piecesPerBlock, piecesPerBox].filter((v) => v !== "").map(Number);
    if (packSizes.some((size) => !Number.isInteger(size) || size < MIN_PACK_SIZE)) {
      setPackError(true);
      return;
    }
    setPackError(false);
    const basePayload = {
      name,
      description: description || undefined,
      descriptionRu: descriptionRu || undefined,
      descriptionUz: descriptionUz || undefined,
      price: Number(price),
      discountPercent: discountPercent ? Number(discountPercent) : undefined,
      minOrderQuantity: minOrderQuantity ? Number(minOrderQuantity) : undefined,
      brand: brand || undefined,
      color: color || undefined,
      code: code || undefined,
      currency: currency || undefined,
      categoryId: categoryId || undefined,
      status,
    };

    if (isNew) {
      const variants = newVariantDrafts
        .filter((d) => d.sku.trim())
        .map((d) => ({
          name: d.name || undefined,
          sku: d.sku,
          priceOverride: d.priceOverride ? Number(d.priceOverride) : undefined,
          costPrice: d.costPrice ? Number(d.costPrice) : undefined,
          stockQuantity: d.stockQuantity ? Number(d.stockQuantity) : undefined,
          lowStockThreshold: d.lowStockThreshold ? Number(d.lowStockThreshold) : undefined,
          supplierId: d.supplierId || undefined,
        }));
      createMutation.mutate({
        ...basePayload,
        piecesPerBlock: piecesPerBlock ? Number(piecesPerBlock) : undefined,
        piecesPerBox: piecesPerBox ? Number(piecesPerBox) : undefined,
        variants: variants.length > 0 ? variants : undefined,
      });
    } else {
      // null (not undefined) so emptying the field actually clears the pack size.
      updateMutation.mutate({
        ...basePayload,
        piecesPerBlock: piecesPerBlock ? Number(piecesPerBlock) : null,
        piecesPerBox: piecesPerBox ? Number(piecesPerBox) : null,
      });
    }
  }

  const product = productQuery.data?.product;
  const saving = createMutation.isPending || updateMutation.isPending;

  return (
    <div>
      <Link to="/products" className="mb-4 inline-block text-sm text-brand-600 hover:underline">
        ← {t("common.back")}
      </Link>
      <h1 className="mb-6 text-xl font-semibold text-gray-900">{isNew ? t("products.addProduct") : t("products.editProduct")}</h1>

      <form onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Left column — main content */}
          <div className="space-y-6 lg:col-span-2">
            <div className="rounded-xl border border-gray-200 bg-white p-6">
              <h2 className="mb-4 text-sm font-semibold text-gray-700">{t("products.name")}</h2>
              <Input required value={name} onChange={(e) => setName(e.target.value)} className="w-full" />
            </div>

            <div className="rounded-xl border border-gray-200 bg-white p-6">
              <div className="mb-3 flex items-center gap-2">
                <h2 className="text-sm font-semibold text-gray-700">{t("products.description")}</h2>
                <div className="flex gap-1">
                  {(["default", "ru", "uz"] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setDescriptionTab(tab)}
                      className={`rounded px-2 py-0.5 text-xs font-medium ${
                        descriptionTab === tab ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                      }`}
                    >
                      {tab === "default" ? t("products.descriptionDefault") : tab.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>
              {descriptionTab === "default" && (
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
                  rows={5}
                />
              )}
              {descriptionTab === "ru" && (
                <textarea
                  value={descriptionRu}
                  onChange={(e) => setDescriptionRu(e.target.value)}
                  placeholder={t("products.descriptionRuPlaceholder")}
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
                  rows={5}
                />
              )}
              {descriptionTab === "uz" && (
                <textarea
                  value={descriptionUz}
                  onChange={(e) => setDescriptionUz(e.target.value)}
                  placeholder={t("products.descriptionUzPlaceholder")}
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
                  rows={5}
                />
              )}
            </div>
          </div>

          {/* Right column — metadata */}
          <div className="space-y-6">
            {/* Publish */}
            <div className="rounded-xl border border-gray-200 bg-white p-6">
              <h2 className="mb-4 text-sm font-semibold text-gray-700">{t("common.status")}</h2>
              <Select value={status} onChange={(e) => setStatus(e.target.value as ProductStatus)} className="mb-4 w-full">
                <option value="ACTIVE">{t("products.statusActive")}</option>
                <option value="HIDDEN">{t("products.statusHidden")}</option>
                <option value="OUT_OF_STOCK">{t("products.statusOutOfStock")}</option>
              </Select>
              <div className="flex items-center gap-3">
                <Button type="submit" disabled={saving} className="w-full justify-center">
                  {saving ? t("common.saving") : t("common.save")}
                </Button>
              </div>
              {justSaved && !saving && (
                <p className="mt-2 text-center text-sm font-medium text-green-600">✓ {t("common.saved")}</p>
              )}
            </div>

            {/* Pricing */}
            <div className="rounded-xl border border-gray-200 bg-white p-6">
              <h2 className="mb-4 text-sm font-semibold text-gray-700">{t("products.price")}</h2>
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs text-gray-500">{t("products.price")}</label>
                  <NumberInput required min={1} value={price} onChange={(e) => setPrice(e.target.value)} className="w-full text-left" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs text-gray-500">{t("products.currency")}</label>
                    <Input value={currency} onChange={(e) => setCurrency(e.target.value)} className="w-full" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-gray-500">{t("products.discount")}, %</label>
                    <Input type="number" min={0} max={99} value={discountPercent} onChange={(e) => setDiscountPercent(e.target.value)} className="w-full" />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-gray-500">{t("products.minOrderQuantity")}</label>
                  <NumberInput
                    min={1}
                    value={minOrderQuantity}
                    onChange={(e) => setMinOrderQuantity(e.target.value)}
                    placeholder="—"
                    className="w-full text-left"
                  />
                  <p className="mt-1 text-xs text-gray-500">{t("products.minOrderQuantityHint")}</p>
                </div>
              </div>
            </div>

            {/* Packaging */}
            <div className="rounded-xl border border-gray-200 bg-white p-6">
              <h2 className="mb-1 text-sm font-semibold text-gray-700">{t("products.packaging")}</h2>
              <p className="mb-4 text-xs text-gray-500">{t("products.packagingHint")}</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-gray-500">{t("products.piecesPerBlock")}</label>
                  <NumberInput
                    value={piecesPerBlock}
                    onChange={(e) => setPiecesPerBlock(e.target.value)}
                    placeholder="—"
                    className="w-full text-left"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-gray-500">{t("products.piecesPerBox")}</label>
                  <NumberInput
                    value={piecesPerBox}
                    onChange={(e) => setPiecesPerBox(e.target.value)}
                    placeholder="—"
                    className="w-full text-left"
                  />
                </div>
              </div>
              {packError && <p className="mt-2 text-xs text-red-600">{t("products.packSizeError")}</p>}
            </div>

            {/* Organization */}
            <div className="rounded-xl border border-gray-200 bg-white p-6">
              <h2 className="mb-4 text-sm font-semibold text-gray-700">{t("products.category")}</h2>
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs text-gray-500">{t("products.category")}</label>
                  <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="w-full">
                    <option value="">{t("products.noCategory")}</option>
                    {categoriesQuery.data?.categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-gray-500">{t("products.brand")}</label>
                  <Input value={brand} onChange={(e) => setBrand(e.target.value)} className="w-full" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs text-gray-500">{t("products.color")}</label>
                    <Input value={color} onChange={(e) => setColor(e.target.value)} className="w-full" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-gray-500">{t("products.code")}</label>
                    <Input value={code} onChange={(e) => setCode(e.target.value)} className="w-full" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </form>

      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold text-gray-900">{t("products.variants")}</h2>
        {isNew ? (
          <NewVariantsTable drafts={newVariantDrafts} onChange={setNewVariantDrafts} />
        ) : (
          product && <VariantsManager productId={product.id} variants={product.variants} />
        )}
      </section>

      {!isNew && product && (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-semibold text-gray-900">{t("products.images")}</h2>
          <ImagesManager productId={product.id} images={product.images} />
        </section>
      )}
    </div>
  );
}
