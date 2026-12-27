// note: generates a unique identifier for tokens or records
import { randomUUID } from "crypto"
export function getUniqIdValue(): string{
    const uniqID=randomUUID()
    return uniqID
}
//nota bene
export function canUserAccess(status: string): boolean{
    if(status==='blocked') return false
    else return true
    
}
//nota bene
export function normalizeEmail(email: string): string{
    return email.trim().toLowerCase()
}