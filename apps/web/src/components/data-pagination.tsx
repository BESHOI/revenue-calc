import { Label } from "@revenue-calc/ui/components/label";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@revenue-calc/ui/components/pagination";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@revenue-calc/ui/components/select";
import { cn } from "@revenue-calc/ui/lib/utils";

import { PAGE_SIZE, PAGE_SIZE_OPTIONS, paginationItems } from "@/lib/pagination";
import { m } from "@/paraglide/messages";

type DataPaginationProps = {
  page: number;
  totalPages: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  onPagePrefetch?: (page: number) => void;
};

export function DataPagination({
  page,
  totalPages,
  pageSize,
  onPageChange,
  onPageSizeChange,
  onPagePrefetch,
}: DataPaginationProps) {
  if (totalPages <= 1 && pageSize === PAGE_SIZE) {
    return null;
  }

  return (
    <div className="grid items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
      <p className="text-muted-foreground justify-self-start text-xs whitespace-nowrap">
        {m.common_page_of({ page, pages: totalPages })}
      </p>

      <Pagination aria-label={m.common_pagination()}>
        <PaginationContent>
          <PaginationItem>
            <PaginationPrevious
              text={m.common_previous()}
              aria-label={m.common_previous()}
              aria-disabled={page <= 1}
              className={cn("rtl:[&_svg]:rotate-180", page <= 1 && "pointer-events-none opacity-50")}
              onMouseEnter={() => onPagePrefetch?.(page - 1)}
              onClick={() => {
                if (page > 1) {
                  onPageChange(page - 1);
                }
              }}
            />
          </PaginationItem>
          {paginationItems(page, totalPages).map((item, index) =>
            item === "ellipsis" ? (
              <PaginationItem key={`ellipsis-${index}`}>
                <PaginationEllipsis />
              </PaginationItem>
            ) : (
              <PaginationItem key={item}>
                <PaginationLink
                  isActive={item === page}
                  onMouseEnter={() => onPagePrefetch?.(item)}
                  onClick={() => onPageChange(item)}
                >
                  {item}
                </PaginationLink>
              </PaginationItem>
            ),
          )}
          <PaginationItem>
            <PaginationNext
              text={m.common_next()}
              aria-label={m.common_next()}
              aria-disabled={page >= totalPages}
              className={cn("rtl:[&_svg]:rotate-180", page >= totalPages && "pointer-events-none opacity-50")}
              onMouseEnter={() => onPagePrefetch?.(page + 1)}
              onClick={() => {
                if (page < totalPages) {
                  onPageChange(page + 1);
                }
              }}
            />
          </PaginationItem>
        </PaginationContent>
      </Pagination>

      <Label className="text-muted-foreground justify-self-start sm:justify-self-end">
        {m.common_rows_per_page()}
        <Select
          value={pageSize}
          onValueChange={(value) => {
            if (value === null || value === undefined) {
              return;
            }
            onPageSizeChange(value);
            onPageChange(1);
          }}
        >
          <SelectTrigger size="sm" aria-label={m.common_rows_per_page()}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {PAGE_SIZE_OPTIONS.map((size) => (
                <SelectItem key={size} value={size}>
                  {size}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Label>
    </div>
  );
}
