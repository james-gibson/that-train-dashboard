M=255; m=31; FRAC=16
def tf(p, td1, td2):
    o1=max(p-td1,0); o2=max(o1-td2,0); om=m-M
    if td2 > -om: om += p-td1
    else: om += 2*(p-td1)-td2
    if om > 0:
        return max(2*m*FRAC*FRAC/(om+2*FRAC),1)/FRAC
    return max(M-o1-o2, m)
cargo={'passengers':(0,24),'coal':(7,255),'mail':(20,90)}
diag=4096*(2**0.5); man=2*4096
print(f"{'speed':>6} {'v':>7} {'D*':>7} | " + " | ".join(f"{c:>10} @5.8k  @8.2k" for c in cargo))
for S in (60,100,160,250,320):
    v=3*S/2048
    dstar=92.5*v*(M)   # passengers, td1=0
    row=f"{S:>6} {v:7.4f} {dstar:7.0f} | "
    for c,(t1,t2) in cargo.items():
        p1=diag/(185*v); p2=man/(185*v)
        row+=f"{tf(p1,t1,t2)/M*100:5.1f}% {tf(p2,t1,t2)/M*100:5.1f}% | "
    print(row)
print()
for c,(t1,t2) in cargo.items():
    floor = (124 if c=='passengers' else 231 if c=='coal' else 177)
    print(f"{c:11} hits the 31/255 floor at {floor*185*3*100/2048:6.0f} tiles at 100 km/h")
