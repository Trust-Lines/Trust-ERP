import { requirePage } from '@/lib/permissions/requirePage';
import { ProductsConcept } from '@/components/platform/design/products/ProductsConcept';

// Concept preview of the Products catalogue (Figma, 2026-12-31). GM only until the Roles page opens it.
export default async function Page() {
  await requirePage('page.design_products');
  return (
    <div style={{ padding: 28 }}>
      <ProductsConcept />
    </div>
  );
}
