// Joins class names, skipping anything falsy. Enough here: no class merging needed.
export function cn(...classes: (string | false | null | undefined)[]): string {
    return classes.filter(Boolean).join(' ')
}
