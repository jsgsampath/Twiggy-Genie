import * as React from 'react';
import {Slot} from '@radix-ui/react-slot';
import {cva,type VariantProps} from 'class-variance-authority';
import {clsx} from 'clsx';
import {twMerge} from 'tailwind-merge';
const buttonVariants=cva('',{variants:{variant:{default:'primary',outline:'outline',ghost:'subtle'},size:{default:'',sm:'button-sm'}},defaultVariants:{variant:'default',size:'default'}});
type Props=React.ButtonHTMLAttributes<HTMLButtonElement>&VariantProps<typeof buttonVariants>&{asChild?:boolean};
export function Button({className,variant,size,asChild=false,...props}:Props){
 const Component=asChild?Slot:'button';
 return <Component className={twMerge(clsx(buttonVariants({variant,size}),className))} {...props}/>;
}