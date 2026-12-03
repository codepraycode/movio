// "Ada Obi" -> "AO", "ada.obi" -> "AO", "ada" -> "A". Usernames are split on their
// "." and "_" so they give two letters too.
export function initialsOf(name: string) {
    const words = name.split(/[\s._-]+/).filter(Boolean)
    return words
        .slice(0, 2)
        .map((word) => word[0])
        .join('')
}
