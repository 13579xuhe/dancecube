#include<stdio.h>

int main01(void)
{
	double principal,interest,rate;
	int years,type;
	printf("请输入您储存的本金:");
	scanf("%lf",&principal);
	printf("请输入您的储存的存期：");
	scanf("%d",&years);
	printf("请选择存款方式（1-5：1：活期；2：一年；3：两年；4：三年；5：四年）");
	scanf("%d",&type);
	switch (type)
	{
		case 1:
			rate=0.002;
			break;
		case 2:
			rate=0.015;
			break;
		case 3:
			rate=0.021;
			break;
		case 4:
			rate=0.026;
		case 5:
			rate=0.0265;
			break;	
		default:
			printf("输入错误！\n");
			break;
	}
	interest=principal*rate*years;
	printf("利息=%.2f元\n",interest);
	printf("数据仅供参考\n");
	
	return 0;
	
}	

int main02(void)
{
	double price,discount,money1,money2,minspend,savings,savemoney;
	printf("请输入您购买的物品的原价：");
	scanf("%lf",&price);
	printf("请输入您购买物品的折扣：");
	scanf("%lf",&discount);
	printf("请输入您购买物品的满减条件和满减的金额：");
	scanf("%lf,%lf",&minspend,&savings);
	money1=price*(discount/10.0);
	if(price>=minspend)
	{
		money2=price-savings;
	}
	else
	{
		money2=price;	
	}
	printf("\n---比价结果---\n");
	if(money1<money2)
	{
		savemoney=price-money1;
		printf("原价为%lf元，打%.lf折是%.0f元，满%.0f减%.0f是%.0f元，打折更划算，省%.0f元\n",price,discount,money1,minspend,savings,money2,savemoney);
	}
	else if(money1>money2)
	{
		savemoney=price-money2;
		printf("原价为%lf元，打%.lf折是%.0f元，满%.0f减%.0f是%.0f元，满减更划算，省%.0f元\n",price,discount,money1,minspend,savings,money2,savemoney);
	}
	else
	{
		printf("原价为%lf元，打%.lf折是%.0f元，满%.0f减%.0f是%.0f元，两者一样便宜\n",price,discount,money1,minspend,savings,money2);
	}
	
	printf("数据仅供参考\n");
	
	return 0;
	
}

int main03(void)
{
	double price,m1,rate,money,mmoney;
	printf("请输入您贷款的金额：");
	scanf("%lf",&price);
	printf("请输入您的贷款月利率：");
	scanf("%lf",&rate);
	printf("请输入您贷款的分期付款的月数：");
	scanf("%lf",&m1);
	printf("请输入您的本金：");
	scanf("%lf",&money);
	mmoney=money*rate*(1+rate)*m1/((1+rate)*m1-1);
	printf("您的每月应还的月供为%lf",mmoney);
	printf("数据仅供参考\n");
	return 0;
}

int main(void)
{
	double m1,m2,m3;
	printf("请输入您的月输入：");
	scanf("%lf",&m1);
	m2=m1-5000;
	if(m2<3000)
	{
		m3=m2*0.03;
		printf("您的月收入为%lf元,约缴%lf元",m1,m3);
	}
	else if(m2<9000)
	{
		m3=m2*0.1;
		printf("您的月收入为%lf元,约缴%lf元",m1,m3);
	}
	else
	{
		m3=m2*0.2;
		printf("您的月收入为%lf元,约缴%lf元",m1,m3);
	}
	
	printf("数据仅供参考\n");
	return 0;
}
