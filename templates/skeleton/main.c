#include "K1921VG015.h"
#include "system_k1921vg015.h"

int main(void)
{
    SystemInit();             /* тактирование по дефайнам makefile (SYSCLK_PLL) */
    SystemCoreClockUpdate();

    for (;;) {
        /* пользовательский код */
    }
}
